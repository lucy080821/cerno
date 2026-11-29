import { VERTICALS, type VerticalId } from "./registry";

/** Một ô của bảng chọn ứng dụng: bốn vertical (đọc từ registry) cộng hai công cụ chung ở host gốc. */
export interface AppTile {
  id: VerticalId | "dashboard" | "ai";
  name: string;
  blurb: string;
  accent: string;
  status: "live" | "soon";
  /** Vertical sở hữu subdomain; null = công cụ chung chạy ở host gốc. */
  vertical: VerticalId | null;
  path: string;
}

/** Màu thương hiệu (BRAND.violet ở packages/schema/src/brand.ts) cho các ô không thuộc vertical nào. */
const BRAND_VIOLET = "#6d5efc";

export function appTiles(): AppTile[] {
  return [
    ...VERTICALS.map<AppTile>((v) => ({ id: v.id, name: v.name, blurb: v.blurb, accent: v.accent, status: v.status, vertical: v.id, path: v.entry })),
    { id: "dashboard", name: "Dashboard", blurb: "Tự thiết kế dashboard từ dữ liệu của bạn", accent: BRAND_VIOLET, status: "live", vertical: null, path: "/dashboards" },
    { id: "ai", name: "Hỏi AI", blurb: "Hỏi đáp và phân tích số liệu bằng chat", accent: BRAND_VIOLET, status: "live", vertical: null, path: "/ai" },
  ];
}
