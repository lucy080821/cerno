import { matchColumns, type ColumnInfo, type Slot } from "@dashboard/schema";
import type { Row } from "@dashboard/chart-engine";
import { getTemplateEntry } from "@/content/templates";
import type { VerticalId } from "../registry";
import { detectAd } from "./ad";
import { detectSeo, detectWeb } from "./digital";
import { dayOf, daysBetween } from "./helpers";
import { detectSocial, detectYoutube } from "./social";
import { PRIORITY_RANK, type Ctx, type Profile, type RoleMap, type VTodo } from "./types";

export * from "./types";

/** Báo cáo dữ liệu cũ hơn ngần này ngày thì chỉ nhắc tải báo cáo mới (các phát hiện khác sẽ so với số liệu cũ, dễ gây hiểu lầm). */
export const STALE_DAYS = 7;

export const PROFILES: readonly Profile[] = [
  { id: "ad", vertical: "ad", templateId: "quang-cao-da-nen-tang", dateRole: "ngay", checkStale: true, detect: detectAd },
  { id: "social", vertical: "social", templateId: "mang-xa-hoi", dateRole: "ngay", checkStale: true, detect: detectSocial },
  { id: "youtube", vertical: "social", templateId: "youtube-kenh", dateRole: "ngay_dang", checkStale: false, detect: detectYoutube },
  { id: "web", vertical: "digital", templateId: "website-ga4", dateRole: "ngay", checkStale: true, detect: detectWeb },
  { id: "seo", vertical: "digital", templateId: "seo-search-console", dateRole: "ngay", checkStale: true, detect: detectSeo },
];

export const profilesOf = (v: VerticalId): Profile[] => PROFILES.filter((p) => p.vertical === v);

const slotsOf = (p: Profile): Slot[] => getTemplateEntry(p.templateId)?.template.slots ?? [];

/**
 * Cột của một nguồn có khớp hồ sơ không: tự khớp vai với tên cột (như khi tạo dashboard từ mẫu); chỉ nhận khi MỌI vai bắt buộc đều khớp.
 * Trả về ánh xạ vai → cột và điểm tin cậy trung bình (để chọn hồ sơ khớp nhất khi một nguồn khớp nhiều hồ sơ).
 */
export function matchProfile(p: Profile, columns: ColumnInfo[]): { map: RoleMap; score: number } | null {
  const slots = slotsOf(p);
  const r = matchColumns(slots, columns);
  if (slots.some((s) => s.required && !r.mapping[s.key])) return null;
  const vals = Object.values(r.confidence);
  return { map: r.mapping, score: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length + Object.keys(r.mapping).length * 0.01 : 0 };
}

/** Hồ sơ khớp nhất của một nguồn trong vertical (null = không nhận ra). */
export function bestProfile(vertical: VerticalId, columns: ColumnInfo[]): { profile: Profile; map: RoleMap } | null {
  let best: { profile: Profile; map: RoleMap; score: number } | null = null;
  for (const profile of profilesOf(vertical)) {
    const m = matchProfile(profile, columns);
    if (m && (!best || m.score > best.score)) best = { profile, map: m.map, score: m.score };
  }
  return best;
}

/** Việc cần làm của MỘT nguồn đã khớp hồ sơ. Không có ngày hợp lệ nào thì không có việc. */
export function computeSourceTodos(profile: Profile, rows: Row[], map: RoleMap, today: string): VTodo[] {
  const dateCol = map[profile.dateRole];
  if (!dateCol) return [];
  let dataMax = "";
  for (const r of rows) {
    const d = dayOf(r[dateCol]);
    if (d && d > dataMax) dataMax = d;
  }
  if (!dataMax) return [];
  const labels = Object.fromEntries(slotsOf(profile).map((s) => [s.key, s.label]));
  const stale = profile.checkStale && daysBetween(dataMax, today) > STALE_DAYS;
  if (stale) {
    return [{ id: `${profile.vertical}:stale_data:${profile.id}`, vertical: profile.vertical, kind: "stale_data", priority: "data", params: { date: dataMax, days: daysBetween(dataMax, today) }, href: "/sources" }];
  }
  const ctx: Ctx = { vertical: profile.vertical, rows, col: map, labels, dataMax, today };
  return profile.detect(ctx);
}

/** Việc nhắc nối dữ liệu khi workspace chưa có nguồn nào khớp (để trang không trống). */
export const connectDataTodo = (vertical: VerticalId): VTodo => ({
  id: `${vertical}:connect_data:${vertical}`, vertical, kind: "connect_data", priority: "data", params: {}, href: "/sources",
});

/** Gộp việc của nhiều nguồn: bỏ trùng mã, sắp theo mức quan trọng (giữ thứ tự gốc trong cùng mức), tối đa `limit`. */
export function mergeTodos(lists: VTodo[][], limit = 20): VTodo[] {
  const seen = new Set<string>();
  const all = lists.flat().filter((t) => !seen.has(t.id) && !!seen.add(t.id));
  return all.map((t, i) => ({ t, i })).sort((a, b) => PRIORITY_RANK[a.t.priority] - PRIORITY_RANK[b.t.priority] || a.i - b.i).map((x) => x.t).slice(0, limit);
}

