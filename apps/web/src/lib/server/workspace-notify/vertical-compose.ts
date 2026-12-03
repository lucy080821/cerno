import type { ColumnInfo } from "@dashboard/schema";
import { insightsSupported, type InsightReport } from "@/lib/verticals/insights";
import type { VerticalId } from "@/lib/verticals/registry";
import { scopeWording, type ScopeNoun } from "@/lib/server/mail/store-wording";
import { composeReport, type ComposeCaches, type ComposeResult, type ReportConfig } from "@/lib/server/reports/compose";
import type { Executor } from "@/lib/server/reports/facts";
import type { ChatFn } from "@/lib/server/reports/write-report";
import { buildEmailInsights, insightsFrequencies } from "./insights-email";
import { buildVerticalDoc, type VerticalSourceIn } from "./vertical-doc";

/**
 * Báo cáo định kỳ của subdomain không bán hàng (ad/social/digital): dựng dashboard ảo từ mẫu của subdomain (`buildVerticalDoc`) rồi soạn
 * bằng ĐÚNG `composeReport` của báo cáo dashboard. Mọi phụ thuộc truyền vào để kiểm thử được.
 */

export type ReportVertical = Exclude<VerticalId, "ecom">;

export const isReportVertical = (v: unknown): v is ReportVertical => v === "ad" || v === "social" || v === "digital";

/** Cách gọi phạm vi trong email ("của kênh này", "Mở Cerno"...). */
export const VERTICAL_NOUN: Record<ReportVertical, ScopeNoun> = {
  ad: { vi: "tài khoản quảng cáo", en: "ad account" },
  social: { vi: "kênh", en: "channel" },
  digital: { vi: "website", en: "website" },
};

/** Thông báo khi workspace chưa có nguồn nào khớp mẫu của subdomain (dùng cả ở API, nên chữ cố định để dịch). */
export const NO_VERTICAL_DATA: Record<ReportVertical, string> = {
  ad: "Chưa có dữ liệu quảng cáo nhận ra được để làm báo cáo. Hãy tải báo cáo quảng cáo (có cột Ngày, Chi phí...) ở trang Nguồn dữ liệu.",
  social: "Chưa có dữ liệu kênh nhận ra được để làm báo cáo. Hãy kết nối YouTube Analytics hoặc tải báo cáo mạng xã hội ở trang Nguồn dữ liệu.",
  digital: "Chưa có dữ liệu website nhận ra được để làm báo cáo. Hãy tải báo cáo GA4 hoặc Search Console ở trang Nguồn dữ liệu.",
};

export interface VerticalWorkspace {
  ownerId: string;
  /** Lần cập nhật dữ liệu gần nhất của các nguồn (ISO), null nếu chưa biết. */
  updatedAt: string | null;
  /** Các nguồn KHÔNG phải đơn hàng của workspace, mới nhất trước. */
  sources: VerticalSourceIn[];
}

/** Tiêu đề và ghi chú của khối nhận định theo subdomain (social dùng chữ mặc định "Nhận định về kênh"). */
const EMAIL_FRAME: Partial<Record<ReportVertical, { heading: { vi: string; en: string }; note: { vi: string; en: string } }>> = {
  ad: {
    heading: { vi: "Nhận định về chi tiêu quảng cáo", en: "Ad spend insights" },
    note: { vi: "Các khoản \"có thể thêm\" là ước tính kèm giả định, không phải cam kết: hãy thử từng bước nhỏ rồi đo lại.", en: "The \"could gain\" amounts are estimates with stated assumptions, not promises: try small steps and measure again." },
  },
  digital: {
    heading: { vi: "Nhận định về website và SEO", en: "Website and SEO insights" },
    note: { vi: "Số lượt \"có thể thêm\" là ước tính, và đây là mối liên hệ trong số liệu của bạn chứ chưa chắc là nguyên nhân: hãy thử rồi đo lại.", en: "The \"could gain\" figures are estimates, and these are patterns in your data, not proven causes: try them and measure again." },
  },
};

export interface VerticalComposeDeps {
  loadWorkspace(workspaceId: string): Promise<VerticalWorkspace | null>;
  exec: Executor;
  chat(ownerId: string): ChatFn;
  origin: string;
  aiAllowed?(ownerId: string, workspaceId: string): Promise<boolean>;
  /** Link "Mở Cerno" trong email (trang của subdomain). */
  openUrl(vertical: ReportVertical): string;
  /** Báo cáo phân tích của một nguồn (cùng engine với trang Phân tích của subdomain); thiếu thì email không có nhận định. */
  insightReport?(sourceId: string, workspaceId: string, columns: ColumnInfo[], vertical: ReportVertical): Promise<InsightReport | null>;
}

export async function composeVerticalReport(
  deps: VerticalComposeDeps,
  workspaceId: string,
  vertical: ReportVertical,
  cfg: ReportConfig,
  opts: { now: Date; caches: ComposeCaches; unsubscribeUrl: string; appName?: string },
): Promise<ComposeResult> {
  const ws = await deps.loadWorkspace(workspaceId);
  if (!ws) return { ok: false, error: "Không tìm thấy dữ liệu của bạn." };
  const names = ws.sources.map((s) => s.name);
  const vd = buildVerticalDoc(vertical, ws.sources, names[0] ?? "Báo cáo");
  if (!vd) return { ok: false, error: NO_VERTICAL_DATA[vertical] };
  const title = vd.used.map((u) => u.name).join(", ").slice(0, 120);

  // Chỉ cho đọc đúng các nguồn của workspace này.
  const allowed = new Set(vd.used.map((u) => u.id));
  const exec: Executor = (sourceId, spec) => (allowed.has(sourceId) ? deps.exec(sourceId, spec) : Promise.reject(new Error("Nguồn dữ liệu không thuộc workspace này.")));

  const key = `ws:${workspaceId}:${vertical}`;
  const r = await composeReport(
    {
      loadDashboard: async () => ({ id: key, name: title, doc: vd.doc, ownerId: ws.ownerId, updatedAt: ws.updatedAt }),
      exec,
      chat: deps.chat,
      viewToken: async () => null,
      origin: deps.origin,
      aiAllowed: deps.aiAllowed ? (ownerId) => deps.aiAllowed!(ownerId, workspaceId) : undefined,
      openUrl: () => deps.openUrl(vertical),
      // Nhận định theo subdomain (kênh, chi tiêu quảng cáo, website/SEO): chỉ báo cáo hằng tuần/tháng (hằng ngày chỉ lặp lại cùng nội dung).
      insights:
        deps.insightReport && insightsSupported(vertical) && insightsFrequencies.has(cfg.frequency)
          ? async () => {
              const reports = (
                await Promise.all(
                  vd.used.map((u) => {
                    const cols = ws.sources.find((x) => x.id === u.id)?.columns;
                    return cols ? deps.insightReport!(u.id, workspaceId, cols, vertical).catch(() => null) : null;
                  }),
                )
              ).filter((r): r is InsightReport => !!r);
              const items = buildEmailInsights(reports);
              return items.length ? { items, url: deps.openUrl(vertical).replace(/\/dashboards$/, "/insights"), ...EMAIL_FRAME[vertical] } : null;
            }
          : undefined,
    },
    key,
    // Không có dashboard thật: ảnh tự chọn theo mẫu, link luôn là trang của subdomain.
    { ...cfg, widget_ids: [], link_mode: "login" },
    opts,
  );
  if (!r.ok) return r;
  return { ...r, email: scopeWording(r.email, VERTICAL_NOUN[vertical]), chat: scopeWording({ subject: "", html: "", text: r.chat }, VERTICAL_NOUN[vertical]).text };
}
