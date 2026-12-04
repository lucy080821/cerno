import type { ReportBody } from "@/lib/server/reports/write-report";
import type { ReportFacts } from "@/lib/server/reports/facts";
import { factRows, seriesRows, type AlertEmailInput } from "@/lib/server/mail/alert-email";
import { formatVnTime } from "@/lib/server/mail/report-email";
import { clip } from "./api";

/**
 * Nội dung tin nhắn Telegram (thuần, chữ thuần, tiếng Việt). Ngắn hơn email: không ảnh, không bảng; link đứng riêng một dòng
 * để Telegram tự biến thành link bấm được. Mọi chữ do người dùng/dữ liệu/AI tạo ra chỉ là chữ thuần (không parse_mode) nên không
 * thể chèn định dạng; xuống dòng và ký tự điều khiển trong tên do người dùng đặt bị bỏ để không giả được dòng khác.
 */

const one = (s: string, n: number) => s.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);

const ICON = { fire: "🔴", remind: "🟠", recover: "🟢", error: "⚪" } as const;
const TAG = { fire: "CẢNH BÁO", remind: "NHẮC LẠI", recover: "ĐÃ BÌNH THƯỜNG", error: "LỖI CẢNH BÁO" } as const;
const HEADLINE = {
  fire: "Điều kiện cảnh báo đã xảy ra",
  remind: "Vẫn đang vi phạm điều kiện",
  recover: "Chỉ số đã trở lại bình thường",
  error: "Luật không chạy được",
} as const;

export function buildAlertChatText(i: AlertEmailInput): string {
  const rule = one(i.ruleName, 100) || "Cảnh báo";
  const out: string[] = [`${ICON[i.kind]} ${TAG[i.kind]}: ${rule}`, one(i.dashboardName, 80), "", `${HEADLINE[i.kind]}.`];
  const sentence = one(i.sentence, 300);
  if (sentence) out.push(`${sentence}.`);
  if (i.kind === "error" && i.errorText) out.push("", one(i.errorText, 300));
  const rows = factRows(i, "vi");
  if (rows.length) out.push("", ...rows.map(([k, v]) => `• ${one(k, 80)}: ${one(v, 80)}`));
  const sr = i.kind === "error" ? null : seriesRows(i, "vi", 6);
  if (sr) {
    out.push("", "Các kỳ gần nhất:", ...sr.rows.map((r) => `• ${one(r.label, 40)}${r.current ? " (hiện tại)" : ""}: ${r.value} (${r.change})`));
    if (sr.stats) out.push(sr.stats);
  }
  if (i.groups?.items.length) {
    out.push("", `Các ${one(i.groups.groupBy, 40)} vi phạm:`, ...i.groups.items.slice(0, 10).map((g) => `• ${one(g.name, 60)}: ${one(g.detail, 30)}`));
    const more = i.groups.more + Math.max(0, i.groups.items.length - 10);
    if (more > 0) out.push(`• và ${more} nhóm khác`);
  }
  if (i.explain) out.push("", `Nhận định: ${one(i.explain, 400)}`);
  if (i.detail?.checkedAt) out.push("", `Kiểm tra lúc ${one(i.detail.checkedAt, 30)} (giờ Việt Nam).`);
  out.push("", `Mở dashboard: ${i.dashboardUrl}`);
  if (i.snoozeUrl) out.push(`Tạm hoãn 24 giờ: ${i.snoozeUrl}`);
  if (i.muteUrl) out.push(`Tắt cảnh báo này: ${i.muteUrl}`);
  out.push("Gõ /stop trong cuộc trò chuyện này để ngừng nhận tin qua Telegram.");
  return clip(out.join("\n"));
}

const ARROW = { up: "▲", down: "▼", flat: "▬" } as const;

export interface ReportChatInput {
  dashboardName: string;
  recipientName: string;
  facts: ReportFacts;
  body: ReportBody | null;
  dashboardUrl: string;
  unsubscribeUrl: string;
}

export function buildReportChatText(i: ReportChatInput): string {
  const f = i.facts;
  const overview = f.mode === "overview";
  const name = one(i.recipientName, 80);
  const out: string[] = [
    `📊 Báo cáo: ${one(i.dashboardName, 80)}`,
    overview ? one(f.period.label, 60) : `${one(f.period.label, 60)} so với ${one(f.prevPeriod.label, 60)}`,
    "",
    name ? `Kính gửi anh/chị ${name},` : "Kính gửi anh/chị,",
  ];
  if (i.body?.executiveSummary) out.push("", one(i.body.executiveSummary, 700));
  if (f.kpis.length) {
    out.push("", "Chỉ số chính:");
    for (const k of f.kpis.slice(0, 8)) {
      const change = !overview && k.growthText ? ` (${k.dir ? ARROW[k.dir] + " " : ""}${one(k.growthText, 30)})` : "";
      out.push(`• ${one(k.title, 60)}: ${k.value ? k.value.text : "—"}${change}`);
    }
  }
  if (overview && f.tops?.length) {
    const t = f.tops[0]!;
    out.push("", `Dẫn đầu (${one(t.chart, 60)}):`, ...t.items.slice(0, 3).map((x) => `• ${one(x.name, 60)}: ${x.value.text}`));
  } else if (f.movers.length) {
    const m = f.movers[0]!;
    if (m.up[0]) out.push("", `Tăng nhiều nhất (${one(m.chart, 60)}): ${one(m.up[0].name, 60)} (${m.up[0].delta.short})`);
    if (m.down[0]) out.push(`Giảm nhiều nhất: ${one(m.down[0].name, 60)} (${m.down[0].delta.short})`);
  }
  if (i.body?.highlights.length) out.push("", "Điểm nổi bật:", ...i.body.highlights.slice(0, 3).map((h) => `✓ ${one(h, 300)}`));
  if (i.body?.concerns.length) out.push("", "Cần lưu ý:", ...i.body.concerns.slice(0, 3).map((h) => `! ${one(h, 300)}`));
  if (i.body?.actions.length) out.push("", "Đề xuất:", ...i.body.actions.slice(0, 3).map((h, n) => `${n + 1}. ${one(h, 300)}`));
  const upd = formatVnTime(f.updatedAt);
  out.push("", `Mở dashboard: ${i.dashboardUrl}`);
  if (upd) out.push(`Số liệu cập nhật lúc ${upd} (giờ Việt Nam).`);
  out.push(`Huỷ nhận báo cáo này: ${i.unsubscribeUrl}`, "Gõ /stop trong cuộc trò chuyện này để ngừng nhận tin qua Telegram.");
  return clip(out.join("\n"));
}
