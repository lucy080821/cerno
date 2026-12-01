import type { VerticalId } from "@/lib/verticals/registry";
import type { OrderSheetRow, SourceRow } from "./types";

/** Một nhóm nguồn theo subdomain (`vertical` null = chưa nhận ra loại dữ liệu). */
export interface SourceGroup {
  key: VerticalId | "none";
  vertical: VerticalId | null;
  sources: SourceRow[];
  sheets: OrderSheetRow[];
  count: number;
}

const ORDER: (VerticalId | "none")[] = ["ecom", "ad", "social", "digital", "none"];

/**
 * Chia nguồn theo subdomain. Sheet đơn hàng luôn thuộc bán hàng. Nhóm của subdomain đang mở (nếu có) đứng đầu; nhóm rỗng bị bỏ.
 * Thứ tự trong một nhóm giữ nguyên thứ tự đầu vào (mới tạo trước).
 */
export function groupSources(sources: SourceRow[], sheets: OrderSheetRow[], current?: VerticalId | null): SourceGroup[] {
  const map = new Map<VerticalId | "none", SourceGroup>();
  const get = (key: VerticalId | "none"): SourceGroup => {
    let g = map.get(key);
    if (!g) map.set(key, (g = { key, vertical: key === "none" ? null : key, sources: [], sheets: [], count: 0 }));
    return g;
  };
  for (const sh of sheets) {
    const g = get("ecom");
    g.sheets.push(sh);
    g.count++;
  }
  for (const src of sources) {
    const g = get(src.vertical ?? "none");
    g.sources.push(src);
    g.count++;
  }
  const order = current && ORDER.includes(current) ? [current, ...ORDER.filter((k) => k !== current)] : ORDER;
  return order.map((k) => map.get(k)).filter((g): g is SourceGroup => !!g && g.count > 0);
}
