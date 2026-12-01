import { DURATION_AXIS, TITLE_FEATURE_LABEL, weekdayName } from "@/components/vertical/insight-text";
import { MATURE_DAYS } from "@/lib/verticals/insights/video";
import { factorTable, keywordTable, videoDetail, videoList, type FactorRow, type Prepared, type VideoRow } from "@/lib/verticals/insights/video-deep";
import type { SourceInfo } from "../sources";
import { VideoArgs } from "./args";
import { findSource } from "./lookup";
import type { ToolDeps, ToolResult } from "./types";
import { ToolError } from "./util";

/* ------------------------------ video_performance ------------------------------ */

const CAVEAT =
  "Chỉ tính video đã đăng từ " + MATURE_DAYS + " ngày trở lên (video mới chưa kịp tích lũy lượt xem). So sánh dùng TRUNG VỊ. 'vs_normal' = lượt xem / lượt xem bình thường của kênh (1 = bằng bình thường). " +
  "Nhóm dưới 3 video chỉ là gợi ý. Đây là tương quan trong dữ liệu, không chứng minh nguyên nhân; nhiều yếu tố đan xen (độ dài, chủ đề, thời điểm).";

const rowOut = (v: VideoRow) => ({
  title: v.title.slice(0, 90),
  date: v.date,
  age_days: v.ageDays,
  views: v.views,
  vs_normal: v.vsNormal,
  rank_among_mature: v.rank,
  engagement_pct: v.engagementPct,
  subs_per_1000_views: v.subsPerK,
  duration_sec: v.durationSec,
  duration_group: v.durationGroup ? DURATION_AXIS[v.durationGroup] : null,
  weekday: weekdayName(v.weekday),
  too_new_to_compare: v.young,
});

const factorOut = (label: (g: string) => string) => (r: FactorRow) => ({ group: label(r.group), videos: r.videos, median_views: r.medianViews, vs_rest: r.vsRest, reliable: r.reliable });

export function videoPayload(source: SourceInfo, p: Prepared, a: ReturnType<typeof VideoArgs.parse>): Record<string, unknown> {
  const head = { source: source.alias, total_videos: p.vids.length, mature_videos: p.mature.length, normal_views_median: Math.round(p.base) || null, caveat: CAVEAT };
  if (p.mature.length < 8) return { ...head, note: "Mới có dưới 8 video đã đăng đủ lâu nên chưa so sánh đáng tin; chỉ nêu số liệu từng video, không kết luận xu hướng." };
  if (a.view === "videos") {
    const r = videoList(p, { sort: a.sort ?? "vs_normal_desc", limit: a.limit ?? 10, includeYoung: a.include_young, keyword: a.keyword });
    return { ...head, matched_videos: r.matched, videos: r.rows.map(rowOut) };
  }
  if (a.view === "keywords") {
    const r = keywordTable(p, { minVideos: a.min_videos ?? 4, limit: Math.min(a.limit ?? 8, 12) });
    return {
      ...head,
      videos_analysed: r.videosAnalysed,
      median_views_all: r.medianViews,
      note: r.videosAnalysed < 15 ? "Cần ít nhất 15 video đã chín có tiêu đề để so sánh từ khoá." : "keyword = cụm 1-2 từ trong tiêu đề; lift = trung vị lượt xem khi tiêu đề CÓ cụm / khi KHÔNG có (trên 1 là hiệu quả hơn).",
      best_keywords: r.top,
      worst_keywords: r.bottom,
    };
  }
  if (a.view === "factors") {
    const r = factorTable(p);
    return {
      ...head,
      videos_analysed: r.videosAnalysed,
      median_views_all: r.medianViews,
      by_duration: r.duration.map(factorOut((g) => DURATION_AXIS[g] ?? g)),
      by_weekday: r.weekday.map(factorOut((g) => weekdayName(Number(g)))),
      by_title_style: r.titleFeatures.map(factorOut((g) => TITLE_FEATURE_LABEL[g] ?? g)),
    };
  }
  if (!a.title) throw new ToolError('view="video" cần tham số title (tên hoặc một phần tên video).');
  const d = videoDetail(p, a.title);
  if (!d.found) {
    return { ...head, found: false, note: d.candidates.length ? "Có nhiều video khớp, hãy gọi lại với tên đầy đủ của một trong số này." : "Không có video nào có tên chứa chuỗi này.", candidates: d.candidates };
  }
  return {
    ...head,
    found: true,
    video: rowOut(d.video),
    engagement_vs_channel_median: d.engagementVsMedian,
    subs_per_view_vs_channel_median: d.subsVsMedian,
    title_keywords: d.keywords,
    most_similar_videos: d.similar.map((s) => ({ title: s.title, date: s.date, views: s.views, vs_normal: s.vsNormal, shared_keywords: s.sharedKeywords })),
  };
}

export async function videoPerformance(raw: unknown, sources: SourceInfo[], deps: ToolDeps): Promise<ToolResult> {
  const a = VideoArgs.parse(raw);
  const source = findSource(sources, a.source);
  if (!deps.videos) throw new ToolError("Công cụ phân tích video chưa sẵn sàng.");
  const p = await deps.videos(source);
  if (!p) throw new ToolError(`Nguồn ${source.alias} không phải danh sách video YouTube (cần cột Tiêu đề video, Ngày đăng, Lượt xem). Hãy dùng query_data cho nguồn này.`);
  return { ok: true, content: JSON.stringify(videoPayload(source, p, a)), status: "Đang phân tích hiệu quả từng video…" };
}
