import type { ColumnInfo } from "@dashboard/schema";
import type { Row } from "@dashboard/chart-engine";
import type { VerticalId } from "../registry";
import { bestProfile, PROFILES, type Ctx, type RoleMap } from "../todos";
import { dayOf } from "../todos/helpers";
import { analyzeAds } from "./ads";
import { analyzeSocialDaily } from "./daily";
import { analyzeSeo, analyzeWeb } from "./web";
import { analyzeVideos } from "./video";
import type { Insight, InsightReport } from "./types";

export * from "./types";
export { analyzeSocialDaily } from "./daily";
export { analyzeVideos } from "./video";
export { analyzeAds } from "./ads";
export * from "./ad-verdict";
export { planScale, poissonBounds, TEST_DAYS, TEST_MULTIPLE, type ScaleAdvice, type ScaleItem, type ScaleMode, type ScalePlan, type ScaleStatus } from "./ad-scale";
export { analyzeSeo, analyzeWeb, expectedCtr } from "./web";
export { fitBudgetModel, projectBudget } from "./ad-forecast";
export { windowDays as windowDaysForTest } from "./daily";

/** Hồ sơ nguồn có phân tích: social (mạng xã hội theo ngày + video YouTube), ad (quảng cáo), digital (GA4 + Search Console). Bán hàng có các trang lãi riêng. */
const ANALYZERS: Record<string, (ctx: Ctx) => InsightReport> = {
  social: analyzeSocialDaily,
  youtube: analyzeVideos,
  ad: analyzeAds,
  web: analyzeWeb,
  seo: analyzeSeo,
};

export const insightsSupported = (vertical: VerticalId): boolean => vertical === "social" || vertical === "ad" || vertical === "digital";

/** Hồ sơ khớp nhất của một nguồn mà có phân tích (null = không phân tích được). */
export function insightProfile(vertical: VerticalId, columns: ColumnInfo[]): { id: string; map: RoleMap } | null {
  if (!insightsSupported(vertical)) return null;
  const best = bestProfile(vertical, columns);
  return best && ANALYZERS[best.profile.id] ? { id: best.profile.id, map: best.map } : null;
}

/** Phân tích MỘT nguồn đã khớp hồ sơ. Không có ngày hợp lệ nào thì không có gì để nói. */
export function computeSourceInsights(profileId: string, rows: Row[], map: RoleMap, today: string): InsightReport | null {
  const profile = PROFILES.find((p) => p.id === profileId);
  const run = ANALYZERS[profileId];
  const dateCol = profile ? map[profile.dateRole] : undefined;
  if (!profile || !run || !dateCol) return null;
  let dataMax = "";
  for (const r of rows) {
    const d = dayOf(r[dateCol]);
    if (d && d > dataMax) dataMax = d;
  }
  if (!dataMax) return null;
  // Danh sách video không có "ngày dữ liệu mới nhất": mốc là hôm nay.
  const labels: Record<string, string> = {};
  return run({ vertical: profile.vertical, rows, col: map, labels, dataMax: profileId === "youtube" ? today : dataMax, today });
}

/** Các điểm chính để đưa lên đầu trang: mức quan trọng cao nhất, tối đa một nhận định mỗi chủ đề trước, rồi lấp đủ. */
export function headlines(insights: Insight[], max = 3): Insight[] {
  const sorted = [...insights].sort((a, b) => b.score - a.score);
  const picked: Insight[] = [];
  const themes = new Set<string>();
  for (const i of sorted) {
    if (picked.length >= max) break;
    if (!themes.has(i.theme)) {
      picked.push(i);
      themes.add(i.theme);
    }
  }
  for (const i of sorted) {
    if (picked.length >= max) break;
    if (!picked.includes(i)) picked.push(i);
  }
  return picked.sort((a, b) => b.score - a.score);
}
