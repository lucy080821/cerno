import type { AlertCondition } from "@dashboard/schema";
import { PLAN_LIMITS, type Plan, type PlanLimits } from "./limits";

/**
 * Kiểm hạn mức theo gói cho báo cáo định kỳ và cảnh báo. Hàm thuần: dùng chung cho API (chặn thật) và giao diện (báo trước),
 * để hai nơi không bao giờ lệch nhau. Mọi vi phạm có `code: "plan_limit"` để giao diện hiện hộp thoại "nâng cấp".
 */

export type { Plan, PlanLimits };

export interface PlanViolation {
  code: "plan_limit";
  message: string;
}

export const normalizePlan = (v: unknown): Plan => (v === "paid" ? "paid" : "free");

export const limitsOf = (plan: Plan): PlanLimits => PLAN_LIMITS[plan];

const violation = (message: string): PlanViolation => ({ code: "plan_limit", message });

const FREQ_NAME = { daily: "hằng ngày", weekly: "hằng tuần", monthly: "hằng tháng" } as const;
const KIND_NAME = {
  threshold: "vượt ngưỡng", change: "thay đổi so với kỳ trước", anomaly: "bất thường", per_group: "theo từng nhóm", stale: "không có dữ liệu mới",
} as const;

/**
 * Kiểm một đăng ký báo cáo. `existing` = số đăng ký hiện có của dashboard; `isNew` = đang TẠO mới (chỉ lúc tạo mới mới đếm hạn mức,
 * để workspace bị hạ gói vẫn sửa/tắt/xoá được các đăng ký cũ).
 */
export function reportViolation(plan: Plan, input: { frequency: "daily" | "weekly" | "monthly"; channels?: readonly string[] }, existing: number, isNew: boolean, telegramOthers = 0): PlanViolation | null {
  const l = limitsOf(plan);
  const badChannel = (input.channels ?? []).find((c) => !(l.channels as readonly string[]).includes(c));
  if (badChannel) return violation(`Gói ${l.label} chỉ gửi báo cáo qua email. Hãy nâng cấp để gửi qua ${badChannel === "telegram" ? "Telegram" : badChannel}.`);
  if (input.channels?.includes("telegram") && telegramOthers >= l.telegramReports) {
    return violation(`Gói ${l.label} chỉ gửi Telegram cho tối đa ${l.telegramReports} báo cáo. Hãy bỏ Telegram ở báo cáo khác hoặc nâng cấp để dùng cho nhiều báo cáo hơn.`);
  }
  if (!l.reportFrequencies.includes(input.frequency)) {
    return violation(`Gói ${l.label} chỉ gửi báo cáo ${l.reportFrequencies.map((f) => FREQ_NAME[f]).join(", ")}. Hãy nâng cấp để gửi báo cáo ${FREQ_NAME[input.frequency]}.`);
  }
  if (isNew && existing >= l.reportSubscriptions) {
    return violation(`Gói ${l.label} chỉ có tối đa ${l.reportSubscriptions} người nhận báo cáo cho mỗi dashboard. Hãy nâng cấp để thêm người nhận.`);
  }
  return null;
}

/** Loại điều kiện của một luật (per_group tính là loại riêng, bất kể điều kiện bên trong). */
export const alertKindOf = (c: AlertCondition): keyof typeof KIND_NAME => c.type;

/**
 * Kiểm một luật cảnh báo (loại điều kiện, kênh gửi, số luật).
 * `telegramOthers` = số luật KHÁC trong workspace đang bật Telegram (không tính chính luật đang sửa).
 */
export function alertViolation(plan: Plan, input: { condition: AlertCondition; channels: readonly string[] }, existing: number, isNew: boolean, telegramOthers = 0): PlanViolation | null {
  const l = limitsOf(plan);
  const kind = alertKindOf(input.condition);
  if (!l.alertTypes.includes(kind)) {
    return violation(`Gói ${l.label} chưa có cảnh báo loại “${KIND_NAME[kind]}”. Hãy nâng cấp để dùng loại này.`);
  }
  const bad = input.channels.find((c) => !(l.channels as readonly string[]).includes(c));
  if (bad) return violation(`Gói ${l.label} chỉ gửi cảnh báo qua email. Hãy nâng cấp để gửi qua ${bad === "telegram" ? "Telegram" : bad}.`);
  if (input.channels.includes("telegram") && telegramOthers >= l.telegramAlertRules) {
    return violation(`Gói ${l.label} chỉ gửi Telegram cho tối đa ${l.telegramAlertRules} cảnh báo. Hãy bỏ Telegram ở cảnh báo khác hoặc nâng cấp để dùng cho nhiều cảnh báo hơn.`);
  }
  if (isNew && existing >= l.alertRules) {
    return violation(`Gói ${l.label} chỉ có tối đa ${l.alertRules} cảnh báo cho mỗi dashboard. Hãy nâng cấp để tạo thêm.`);
  }
  return null;
}


/** Nhà cung cấp OAuth của các KÊNH ĐĂNG BÀI (mỗi tài khoản/Fanpage kết nối là một kênh). YouTube Analytics và TikTok Shop không tính. */
export const CHANNEL_PROVIDERS: readonly string[] = ["google_youtube_publish", "facebook_pages", "tiktok", "instagram", "linkedin"];
export const isChannelProvider = (provider: string): boolean => CHANNEL_PROVIDERS.includes(provider);

/** Nền tảng (nhà cung cấp OAuth) chỉ gói Trả phí được kết nối và đăng bài. Tài khoản đã kết nối từ trước vẫn giữ, nhưng gói Miễn phí không đăng thêm được. */
export const PAID_ONLY_PROVIDERS: readonly string[] = ["tiktok", "instagram"];

export function platformViolation(plan: Plan, provider: string): PlanViolation | null {
  if (plan === "paid" || !PAID_ONLY_PROVIDERS.includes(provider)) return null;
  return violation(`TikTok và Instagram chỉ có ở gói ${PLAN_LIMITS.paid.label}. Hãy nâng cấp để kết nối và đăng bài lên hai nền tảng này.`);
}

/** Dung lượng dễ đọc: 300 MB, 1,5 GB. */
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(bytes % 1024 ** 3 === 0 ? 0 : 1).replace(".", ",")} GB`;
  return `${Math.max(0, Math.round(bytes / 1024 / 1024))} MB`;
}

/**
 * Kiểm số KÊNH. Một kênh là nhóm tài khoản của cùng một thương hiệu trên nhiều nền tảng (mỗi nền tảng tối đa một tài khoản), `active` = số kênh
 * hiện có. Chỉ chặn việc THÊM kênh mới: workspace bị hạ gói giữ nguyên kênh cũ nhưng không thêm được.
 */
export function channelViolation(plan: Plan, active: number): PlanViolation | null {
  const l = limitsOf(plan);
  if (active < l.maxChannels) return null;
  return violation(`Gói ${l.label} chỉ có tối đa ${l.maxChannels} kênh (mỗi kênh gồm các tài khoản Facebook, YouTube, TikTok... của cùng một thương hiệu). Hãy xoá một kênh hoặc nâng cấp để thêm kênh.`);
}

/** Kiểm dung lượng media: `used` đang dùng, `adding` sắp thêm (byte). */
export function storageViolation(plan: Plan, used: number, adding: number): PlanViolation | null {
  const l = limitsOf(plan);
  if (used + adding <= l.storageBytes) return null;
  return violation(`Thư viện của gói ${l.label} chứa tối đa ${formatBytes(l.storageBytes)} media. Hãy xoá bớt video, ảnh cũ hoặc nâng cấp để có thêm dung lượng.`);
}

/** Kiểm số phút nhận dạng lời thoại bằng key dùng chung: `used` đã dùng trong tháng, `adding` sắp thêm (phút). */
export function sttViolation(plan: Plan, used: number, adding: number): PlanViolation | null {
  const l = limitsOf(plan);
  if (used + adding <= l.sttMinutes) return null;
  return violation(`Gói ${l.label} được AI nghe lời thoại tối đa ${l.sttMinutes} phút mỗi tháng và số phút còn lại không đủ cho video này. Hãy nâng cấp, hoặc gắn key ElevenLabs/OpenAI của bạn ở Cài đặt AI để không bị giới hạn.`);
}

/** AI nghe tới giây `at` của một video có được không (gói Miễn phí chỉ nghe phần đầu). */
export function speechLengthViolation(plan: Plan, at: number): PlanViolation | null {
  const l = limitsOf(plan);
  if (at < l.sttVideoSeconds) return null;
  return violation(`Gói ${l.label} nghe lời thoại ${l.sttVideoSeconds / 60} phút đầu của mỗi video. Hãy nâng cấp để AI nghe hết video dài.`);
}

/** Tách video dài thành Short: `used` = số video đã dùng lượt thử của workspace, KỂ CẢ video đang xét. null = được. */
export function repurposeViolation(plan: Plan, used: number): PlanViolation | null {
  const l = limitsOf(plan);
  if (l.repurpose || used <= l.repurposeTrial) return null;
  return violation(`Gói ${l.label} được tách thử ${l.repurposeTrial} video thành Short và bạn đã dùng hết. Hãy nâng cấp để tách không giới hạn và bỏ dấu Cerno.`);
}

/** Kiểm số bài đăng/hẹn giờ trong một ngày VN: `used` đã có trong ngày đó, `adding` sắp thêm. */
export function postsViolation(plan: Plan, used: number, adding: number): PlanViolation | null {
  const l = limitsOf(plan);
  if (used + adding <= l.postsPerDay) return null;
  return violation(`Gói ${l.label} đăng hoặc hẹn giờ tối đa ${l.postsPerDay} bài mỗi ngày. Hãy chọn ngày khác hoặc nâng cấp.`);
}

/** Đầu tháng này theo giờ Việt Nam, dạng ISO UTC. */
export function startOfMonthVn(now: Date): string {
  const vn = new Date(now.getTime() + 7 * 3_600_000);
  return new Date(Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), 1) - 7 * 3_600_000).toISOString();
}

/** Lỗi khi hết lượt tạo cảnh báo bằng AI trong tháng. */
export function aiParseViolation(plan: Plan): PlanViolation {
  const l = limitsOf(plan);
  return violation(`Gói ${l.label} chỉ được tạo cảnh báo bằng AI tối đa ${l.aiAlertParsePerMonth} lần mỗi tháng và bạn đã dùng hết. Bạn vẫn có thể dùng “Tự cài”, hoặc nâng cấp để không giới hạn.`);
}

/** Đã hết hạn mức email trong ngày của workspace. */
export function mailLimitMessage(plan: Plan): string {
  return `Đã đạt giới hạn ${limitsOf(plan).mailsPerDay} email mỗi ngày của gói ${limitsOf(plan).label}; email này bị bỏ qua.`;
}

/** Tháng theo giờ Việt Nam (yyyy-mm) làm khoá bộ đếm theo tháng. */
export function monthKeyVn(now: Date): string {
  return new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 7);
}

/** Đầu ngày hôm nay theo giờ Việt Nam, dạng ISO UTC (mốc đếm email trong ngày). */
export function startOfDayVn(now: Date): string {
  const vn = new Date(now.getTime() + 7 * 3_600_000);
  return new Date(Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate()) - 7 * 3_600_000).toISOString();
}

/** Lỗi khi lưu kịch bản định giá vượt số lượng của gói (đếm cả workspace). */
/** Tính năng chỉ có ở gói Trả phí (cờ boolean trong PLAN_LIMITS). */
export function featureViolation(plan: Plan, feature: "leakDetection" | "smartPricing" | "ideas" | "translateSubs"): PlanViolation | null {
  if (limitsOf(plan)[feature]) return null;
  return violation(`Tính năng này nằm trong gói ${PLAN_LIMITS.paid.label}. Nâng cấp để dùng.`);
}

export function scenarioViolation(plan: Plan, existing: number): PlanViolation | null {
  const l = limitsOf(plan);
  if (existing < l.savedScenarios) return null;
  return violation(`Gói ${l.label} chỉ lưu tối đa ${l.savedScenarios} kịch bản định giá. Hãy xoá bớt kịch bản cũ hoặc nâng cấp để lưu thêm.`);
}

/**
 * Đợt dùng thử: `TRIAL_ALL_PAID_UNTIL=yyyy-mm-dd` (biến môi trường hoặc bảng `app_config`) cho MỌI workspace dùng gói Trả phí tới hết ngày đó
 * (giờ VN). Bỏ trống, sai định dạng hoặc ngày đã qua = tắt. Chỉ đọc được ở máy chủ (trình duyệt không có biến này).
 */
export function trialUntil(env: Record<string, string | undefined> = typeof process !== "undefined" ? process.env : {}): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((env.TRIAL_ALL_PAID_UNTIL ?? "").trim());
  if (!m) return null;
  // 23:59:59 giờ VN (UTC+7) của ngày đó.
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3], 16, 59, 59);
  return Number.isFinite(t) ? new Date(t) : null;
}

/**
 * Gói thực tế tại thời điểm `now` (đang có đợt dùng thử `TRIAL_ALL_PAID_UNTIL` thì luôn là Trả phí): gói Trả phí đã quá hạn (`plan_until` trước now) thì coi là Miễn phí, kể cả khi cron chưa kịp hạ.
 * `planUntil` NULL = nâng cấp thủ công cũ, không hết hạn.
 */
export function effectivePlan(plan: unknown, planUntil: string | null | undefined, now: Date): Plan {
  const trial = trialUntil();
  if (trial && now.getTime() <= trial.getTime()) return "paid";
  const p = normalizePlan(plan);
  if (p === "paid" && planUntil && Date.parse(planUntil) < now.getTime()) return "free";
  return p;
}
