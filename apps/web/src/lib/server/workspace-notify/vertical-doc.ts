import { applyTemplate, Dashboard, getPages, pageIdOf, type ColumnInfo } from "@dashboard/schema";
import { getTemplateEntry } from "@/content/templates";
import { bestProfile } from "@/lib/verticals/todos";
import type { VerticalId } from "@/lib/verticals/registry";

/**
 * Báo cáo định kỳ của subdomain KHÔNG bán hàng (quảng cáo / mạng xã hội / website): không có bộ chỉ số cố định như cửa hàng, nên dựng
 * một dashboard ẢO từ chính các mẫu của subdomain (quang-cao-da-nen-tang, mang-xa-hoi, youtube-kenh, website-ga4, seo-search-console)
 * áp lên các nguồn của workspace tự khớp được cột (cùng cách khớp với Việc cần làm của subdomain). Dashboard ảo đi qua ĐÚNG đường ống báo
 * cáo dashboard (KPI so kỳ, nhóm tăng giảm, ảnh biểu đồ, AI viết, email), nên số khớp dashboard tạo từ mẫu. Hàm thuần, không lưu gì.
 */

export interface VerticalSourceIn {
  id: string;
  name: string;
  columns: ColumnInfo[];
}

export interface VerticalDoc {
  doc: Dashboard;
  /** Các nguồn đã dùng (theo thứ tự trong báo cáo) và mẫu áp lên từng nguồn. */
  used: { id: string; name: string; templateId: string }[];
}

/** Tối đa ngần này nguồn trong một báo cáo (mỗi nguồn góp KPI + biểu đồ của một mẫu; facts và ảnh vẫn bị cắt theo giới hạn chung). */
export const MAX_REPORT_SOURCES = 3;

const cutName = (s: string) => (s.length > 40 ? s.slice(0, 39) + "…" : s);

export function buildVerticalDoc(vertical: VerticalId, inputs: VerticalSourceIn[], name = "Báo cáo"): VerticalDoc | null {
  const parts: { doc: Dashboard; src: VerticalSourceIn; templateId: string }[] = [];
  for (const src of inputs) {
    if (parts.length >= MAX_REPORT_SOURCES) break;
    const m = bestProfile(vertical, src.columns);
    const entry = m && getTemplateEntry(m.profile.templateId);
    if (!m || !entry) continue;
    let n = 0;
    try {
      const r = applyTemplate(entry.template, m.map, { id: src.id, type: "upload", name: src.name, columns: src.columns }, {
        // Id tất định (theo nguồn) để bộ nhớ đệm và ảnh ổn định giữa các lần soạn.
        newId: () => `${src.id.slice(0, 8)}-${++n}`,
      });
      parts.push({ doc: r.doc, src, templateId: m.profile.templateId });
    } catch {
      /* mẫu không áp được cho nguồn này: bỏ qua nguồn */
    }
  }
  if (!parts.length) return null;

  const multi = parts.length > 1;
  const base = parts[0].doc;
  let offset = 0;
  const widgets: Dashboard["widgets"] = [];
  const sources: Dashboard["sources"] = [];
  const calculatedFields: Dashboard["calculatedFields"] = [];
  for (const p of parts) {
    // Xếp các mẫu (và các trang của mỗi mẫu) nối tiếp nhau theo chiều dọc để "thứ tự đọc" (KPI, biểu đồ) đi hết trang/nguồn này
    // rồi mới tới trang/nguồn sau.
    const pages = getPages(p.doc);
    const step = p.doc.canvas.height + 100;
    for (const w of p.doc.widgets) {
      const pageIndex = Math.max(0, pages.findIndex((pg) => pg.id === pageIdOf(p.doc, w)));
      const c = w.config;
      const config = multi && (c.kind === "chart" || c.kind === "kpi") && c.title ? { ...c, title: `${c.title} · ${cutName(p.src.name)}` } : c;
      widgets.push({ ...w, y: w.y + offset + pageIndex * step, pageId: undefined, config } as Dashboard["widgets"][number]);
    }
    offset += Math.max(1, pages.length) * step;
    sources.push(...p.doc.sources);
    calculatedFields.push(...p.doc.calculatedFields);
  }
  const doc = Dashboard.parse({
    ...base,
    name,
    pages: [],
    filters: [],
    widgets,
    sources,
    calculatedFields,
    canvas: { ...base.canvas, height: offset },
  });
  return { doc, used: parts.map((p) => ({ id: p.src.id, name: p.src.name, templateId: p.templateId })) };
}
