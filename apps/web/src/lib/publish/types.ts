import { CardPlan, EndScreenPlan, MAX_CARDS, NextVideo, StudioDone, YT_TAGS_MAX, ytTagsUsed } from "./yt-extras";
import { z } from "zod";

/**
 * Kiểu dùng chung (trình duyệt + máy chủ) của tính năng Đăng bài (subdomain social): nền tảng, trạng thái, tuỳ chọn riêng
 * từng nền tảng và schema kiểm dữ liệu gửi lên API. Không import gì của máy chủ.
 */
export const PLATFORMS = ["facebook", "youtube", "tiktok", "instagram", "linkedin"] as const;
export type Platform = (typeof PLATFORMS)[number];

/** Tên nền tảng (tên riêng, không dịch). Video ngắn hay dài thì xem `platformLabel`. */
export const PLATFORM_LABEL: Record<Platform, string> = {
  facebook: "Facebook",
  youtube: "YouTube",
  tiktok: "TikTok",
  instagram: "Instagram",
  linkedin: "LinkedIn",
};
/** Tên ngắn của nền tảng (tên riêng, không dịch). */
export const PLATFORM_NAME: Record<Platform, string> = PLATFORM_LABEL;

/**
 * Video ngắn (Short/Reel) hay video dài, tự nhận diện từ thời lượng + khung hình đã lưu lúc tải lên (không cần người dùng chọn):
 * dài hơn 3 phút HOẶC khung ngang (rộng > cao) là video dài; còn lại (dọc/vuông, ≤ 3 phút; chưa rõ thì coi là ngắn) là video ngắn.
 */
export const SHORT_MAX_SEC = 180;
export type VideoFormat = "short" | "long";
export interface VideoShape {
  durationSec: number | null;
  width: number | null;
  height: number | null;
}
export function videoFormat(v: VideoShape): VideoFormat {
  if (v.durationSec !== null && v.durationSec > SHORT_MAX_SEC + 0.5) return "long";
  if (v.width && v.height && v.width > v.height) return "long";
  return "short";
}
/**
 * Facebook Reels Publishing API chỉ nhận video 3–90 giây, khung dọc: video dọc dài hơn (dù vẫn là "Short" với YouTube) được đăng
 * thành video thường của Page. Kiểm lại với tài liệu Meta khi họ nới giới hạn Reels.
 */
export const FB_REEL_MAX_SEC = 90;
/** Instagram: MỌI video đăng qua API đều là Reels, dài 3 giây – 15 phút. */
export const IG_VIDEO_MIN_SEC = 3;
export const IG_VIDEO_MAX_SEC = 15 * 60;

/** Video này lên nền tảng dưới dạng ngắn (Reels/Shorts) hay video thường. TikTok, LinkedIn không phân biệt. */
export function postFormat(p: Platform, v: VideoShape): VideoFormat {
  if (p === "instagram") return "short";
  const f = videoFormat(v);
  if (p === "facebook" && f === "short" && v.durationSec !== null && v.durationSec > FB_REEL_MAX_SEC + 0.5) return "long";
  return f;
}

/**
 * Loại nội dung trong thư viện: video hoặc ảnh (cùng bảng `social_videos`, cột `kind`, migration 0040). Mỗi nền tảng nhận loại nào:
 * YouTube chỉ nhận video qua API. Ảnh trên Facebook là bài ảnh của Page (không phải Reel), trên TikTok là bài ảnh (photo mode).
 */
export const MEDIA_KINDS = ["video", "image"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];
export const PLATFORM_MEDIA: Record<Platform, MediaKind[]> = {
  facebook: ["video", "image"],
  youtube: ["video"],
  tiktok: ["video", "image"],
  instagram: ["video", "image"],
  linkedin: ["video", "image"],
};
/**
 * Nền tảng TẠM ẨN khỏi giao diện (chưa cài được app trên máy chủ). Mã đăng bài vẫn giữ nguyên;
 * bỏ khỏi danh sách này là hiện lại ở tab Tài khoản, màn soạn bài, thư viện, lịch.
 * LinkedIn từng ẩn 09/12/2026 (chưa có app); đã bật lại cùng ngày sau khi đặt khoá ở app_config.
 */
export const HIDDEN_PLATFORMS: readonly Platform[] = [];
export const VISIBLE_PLATFORMS: Platform[] = PLATFORMS.filter((p) => !HIDDEN_PLATFORMS.includes(p));
/** Khoá tạm ở bản beta (chỉ giao diện): hiện nhưng không kết nối/đăng được, ghi "chỉ có ở bản chính thức". Rỗng = mở hết. */
export const BETA_LOCKED: readonly Platform[] = ["instagram", "linkedin"];
export const BETA_LOCK_NOTE = "Chỉ có ở bản chính thức, chưa có ở bản beta.";
export const platformsFor = (kind: MediaKind): Platform[] => VISIBLE_PLATFORMS.filter((p) => PLATFORM_MEDIA[p].includes(kind));
const SHORT_LABEL: Partial<Record<Platform, string>> = { facebook: "Facebook Reels", youtube: "YouTube Shorts", instagram: "Instagram Reels" };
const LONG_LABEL: Partial<Record<Platform, string>> = { facebook: "Video Facebook", youtube: "Video YouTube", instagram: "Instagram Reels" };
/**
 * Nhãn nền tảng theo nội dung: ảnh = tên nền tảng; video có `shape` thì theo dạng thật sẽ đăng (Reels/Shorts hay video thường);
 * video chưa rõ (vd ô lọc) thì chỉ tên nền tảng.
 */
export function platformLabel(p: Platform, kind: MediaKind = "video", shape?: VideoShape | null): string {
  if (kind === "image" || !shape) return PLATFORM_NAME[p];
  return (postFormat(p, shape) === "short" ? SHORT_LABEL[p] : LONG_LABEL[p]) ?? PLATFORM_NAME[p];
}

/** Nhà cung cấp OAuth tương ứng với mỗi nền tảng (oauth_connections.provider). */
export const PLATFORM_PROVIDER: Record<Platform, string> = {
  facebook: "facebook_pages",
  youtube: "google_youtube_publish",
  tiktok: "tiktok",
  instagram: "instagram",
  linkedin: "linkedin",
};
export const providerPlatform = (provider: string): Platform | null =>
  (PLATFORMS.find((p) => PLATFORM_PROVIDER[p] === provider) ?? null);

export const POST_STATUSES = ["draft", "scheduled", "publishing", "processing", "published", "failed", "canceled"] as const;
export type PostStatus = (typeof POST_STATUSES)[number];
/** Trạng thái người dùng còn sửa được nội dung/giờ. */
export const EDITABLE: PostStatus[] = ["draft", "scheduled", "failed", "canceled"];
export const isEditable = (s: PostStatus): boolean => EDITABLE.includes(s);

export const STATUS_LABEL: Record<PostStatus, string> = {
  draft: "Nháp",
  scheduled: "Đã hẹn giờ",
  publishing: "Đang đăng",
  processing: "Nền tảng đang xử lý",
  published: "Đã đăng",
  failed: "Lỗi",
  canceled: "Đã huỷ",
};

/**
 * Hẹn giờ CÓ SẴN của nền tảng (YouTube `publishAt`, Facebook Reels `scheduled_publish_time`): khi lên lịch, Cerno tải video lên ngay
 * và nhờ nền tảng tự công khai đúng giờ, nên bài hiện trong lịch của YouTube Studio / Meta Business Suite. TikTok không có hẹn giờ
 * qua API nên Cerno tự đăng lúc tới giờ. Giờ quá gần (dưới mức tối thiểu) hoặc quá xa thì cũng để Cerno tự đăng.
 */
export const NATIVE_SCHEDULE: Partial<Record<Platform, { minMs: number; maxMs: number }>> = {
  youtube: { minMs: 15 * 60_000, maxMs: 365 * 86400_000 },
  // Facebook cho hẹn Reel từ khoảng 10–20 phút tới vài tháng; dùng khoảng an toàn. CHƯA kiểm với Page thật.
  facebook: { minMs: 20 * 60_000, maxMs: 29 * 86400_000 },
};

/** Mốc (ms) để hẹn giờ trên nền tảng, hoặc null nếu bài này để Cerno tự đăng. YouTube chỉ hẹn được video sẽ CÔNG KHAI. */
export function nativeScheduleAt(platform: Platform, options: Record<string, unknown> | null | undefined, scheduledAt: string | null | undefined, now: number): number | null {
  const w = NATIVE_SCHEDULE[platform];
  const at = scheduledAt ? Date.parse(scheduledAt) : NaN;
  if (!w || !Number.isFinite(at) || at - now < w.minMs || at - now > w.maxMs) return null;
  if (platform === "youtube") {
    const o = YoutubeOptions.safeParse(options ?? {});
    if (!o.success || o.data.privacy !== "public") return null;
  }
  return at;
}

/** Bài đã được tải lên và hẹn giờ ngay trên nền tảng (chưa công khai). */
export const isPlatformScheduled = (p: { status: PostStatus; remoteUrl: string | null }): boolean => p.status === "scheduled" && !!p.remoteUrl;

/** Nhãn trạng thái hiển thị, phân biệt "Cerno sẽ đăng" với "đã hẹn trên nền tảng". */
export const postStatusLabel = (p: { status: PostStatus; remoteUrl: string | null; platform: Platform }): string =>
  isPlatformScheduled(p) ? `Đã hẹn trên ${PLATFORM_NAME[p.platform]}` : STATUS_LABEL[p.status];

/** Tách `last_error` (ghép bởi `rawErr`, có thể bị cắt ở 500 ký tự) thành câu báo lỗi, nguyên nhân và lỗi gốc của nền tảng. */
export function splitPostError(message: string): { text: string; cause: string | null; raw: string | null } {
  const [head = "", raw] = message.split(/\s*\[Lỗi gốc: ([\s\S]*)$/);
  const [text = "", cause] = head.split(/\s*Nguyên nhân: ([\s\S]*)$/);
  return { text: text.trim(), cause: cause?.replace(/\.\s*$/, "") || null, raw: raw?.replace(/\]\s*$/, "") || null };
}

/** Giới hạn nội dung (kiểm lại với tài liệu mới nhất của từng nền tảng). */
export const LIMITS = {
  youtubeTitle: 100,
  youtubeDescription: 5000,
  tiktokCaption: 2200,
  facebookCaption: 2200,
  /** Instagram: caption tối đa 2.200 ký tự, tối đa 30 hashtag. */
  instagramCaption: 2200,
  /** Posts API của LinkedIn: commentary tối đa 3.000 ký tự. */
  linkedinCaption: 3000,
  /** Bài ảnh TikTok: tiêu đề tối đa 90 ký tự, mô tả tối đa 4.000. */
  tiktokPhotoTitle: 90,
  tiktokPhotoDescription: 4000,
  hashtags: 30,
} as const;

export const TIKTOK_PRIVACY = ["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "FOLLOWER_OF_CREATOR", "SELF_ONLY"] as const;
export type TiktokPrivacy = (typeof TIKTOK_PRIVACY)[number];
export const TIKTOK_PRIVACY_LABEL: Record<TiktokPrivacy, string> = {
  PUBLIC_TO_EVERYONE: "Mọi người",
  MUTUAL_FOLLOW_FRIENDS: "Bạn bè",
  FOLLOWER_OF_CREATOR: "Người theo dõi",
  SELF_ONLY: "Chỉ mình tôi",
};

export const YoutubeOptions = z.object({
  privacy: z.enum(["public", "unlisted", "private"]).default("public"),
  categoryId: z.string().regex(/^\d{1,3}$/).default("22"),
  madeForKids: z.boolean().default(false),
  /** Playlist của kênh để thêm video vào sau khi đăng (bỏ trống = không thêm). */
  playlistId: z.string().regex(/^[A-Za-z0-9_-]{10,64}$/).optional(),
  tags: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  /** Short trỏ tới video dài (link cuối mô tả + bình luận). */
  next: NextVideo.optional(),
  /** Kế hoạch thẻ và end screen của video dài, Studio phải làm tay (API không có). */
  cards: z.array(CardPlan).max(MAX_CARDS).optional(),
  endScreen: EndScreenPlan.optional(),
  /** Việc ở YouTube Studio người dùng đã tick xong. */
  studio: StudioDone.optional(),
});
export type YoutubeOptions = z.infer<typeof YoutubeOptions>;

export const TiktokOptions = z.object({
  /** KHÔNG có mặc định: người dùng phải tự chọn (yêu cầu của TikTok). */
  privacy_level: z.enum(TIKTOK_PRIVACY).optional(),
  /** Tắt sẵn cả ba: TikTok yêu cầu người dùng tự bật từng mục. */
  disable_comment: z.boolean().default(true),
  disable_duet: z.boolean().default(true),
  disable_stitch: z.boolean().default(true),
  /** Khai báo nội dung thương mại: quảng cáo cho đối tác (nội dung có thương hiệu). */
  brand_content_toggle: z.boolean().default(false),
  /** Khai báo nội dung thương mại: quảng bá hàng/doanh nghiệp của chính mình. */
  brand_organic_toggle: z.boolean().default(false),
});
export type TiktokOptions = z.infer<typeof TiktokOptions>;

export const FacebookOptions = z.object({}).strict();

/** LinkedIn: ai thấy bài (Công khai / Chỉ kết nối). */
export const LINKEDIN_VISIBILITY = ["PUBLIC", "CONNECTIONS"] as const;
export const LinkedinOptions = z.object({
  visibility: z.enum(LINKEDIN_VISIBILITY).default("PUBLIC"),
});
export type LinkedinOptions = z.infer<typeof LinkedinOptions>;

/**
 * Ảnh bìa (thumbnail) của bài, lưu ở `options.cover` (dùng chung mọi nền tảng):
 * - `path`: ảnh JPEG trong bucket social-videos (`<workspace>/covers/<video>-<8 hex>.jpg`), áp cho YouTube (`thumbnails.set`) và Facebook.
 * - `timeMs`: khung hình trong video, áp cho TikTok (`video_cover_timestamp_ms`: TikTok KHÔNG nhận ảnh tải lên).
 * Không có `options.cover` = để nền tảng tự chọn.
 */
export const COVER_PATH_RE = /^[0-9a-f-]{36}\/covers\/[0-9a-f-]{36}-[0-9a-f]{8}\.jpg$/;
export const COVER_MAX_BYTES = 2 * 1024 * 1024;
export const PostCover = z
  .object({
    path: z.string().regex(COVER_PATH_RE).optional(),
    timeMs: z.number().int().min(0).max(4 * 3600_000).optional(),
  })
  .strict();
export type PostCover = z.infer<typeof PostCover>;

/** Ảnh bìa hợp lệ trong options, hoặc null. */
export function coverOf(options: Record<string, unknown> | null | undefined): PostCover | null {
  const r = PostCover.safeParse(options?.cover);
  return r.success && (r.data.path || r.data.timeMs !== undefined) ? r.data : null;
}

/**
 * Carousel và Story (không cần migration, lưu trong `options` của từng bài, mọi nền tảng):
 * - `carousel`: mã các ảnh THƯ VIỆN đi kèm ảnh chính, theo thứ tự (tối đa `MAX_CAROUSEL - 1`), thành MỘT bài nhiều ảnh
 *   (Facebook, Instagram, LinkedIn, TikTok). Chỉ áp cho bài ảnh.
 * - `story`: đăng thành Story (Facebook Page, Instagram), ảnh hoặc video dọc, không có chữ bài. Không đi cùng carousel.
 */
export const MAX_CAROUSEL = 10;
export const STORY_PLATFORMS: readonly Platform[] = ["facebook", "instagram"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const CarouselIds = z.array(z.string().regex(UUID_RE)).max(MAX_CAROUSEL - 1);

/** Ảnh phụ của carousel (không gồm ảnh chính); không hợp lệ thì rỗng. */
export function carouselOf(options: Record<string, unknown> | null | undefined): string[] {
  const r = CarouselIds.safeParse(options?.carousel);
  return r.success ? r.data : [];
}
export const isStory = (options: Record<string, unknown> | null | undefined): boolean => options?.story === true;

/**
 * Ảnh bìa người dùng đã chọn cho MỘT video (để hiện ở thư viện thay cho khung hình tự động): lấy ảnh `cover.path` của bài
 * theo thứ tự YouTube → Facebook → LinkedIn → TikTok, bỏ bài đã huỷ. Chỉ nhận đường dẫn nằm trong thư mục `covers/` của đúng workspace.
 */
export function libraryCoverPath(posts: { platform: string; status: string; options?: Record<string, unknown> | null }[], workspaceId: string): string | null {
  const order = ["youtube", "facebook", "linkedin", "tiktok"];
  const ranked = posts.filter((p) => p.status !== "canceled").sort((a, b) => order.indexOf(a.platform) - order.indexOf(b.platform));
  for (const p of ranked) {
    const path = coverOf(p.options)?.path;
    if (path && path.startsWith(`${workspaceId}/covers/`) && !path.includes("..")) return path;
  }
  return null;
}

/** Danh mục YouTube hay dùng (id theo vùng VN/US). */
export const YT_CATEGORIES: [string, string][] = [
  ["1", "Phim và hoạt hình"],
  ["22", "Mọi người và blog"],
  ["24", "Giải trí"],
  ["26", "Hướng dẫn và phong cách"],
  ["27", "Giáo dục"],
  ["28", "Khoa học và công nghệ"],
  ["17", "Thể thao"],
  ["10", "Âm nhạc"],
  ["20", "Trò chơi"],
  ["19", "Du lịch và sự kiện"],
  ["23", "Hài kịch"],
  ["25", "Tin tức và chính trị"],
  ["15", "Thú cưng và động vật"],
  ["2", "Ô tô và xe cộ"],
  ["29", "Hoạt động xã hội và phi lợi nhuận"],
];

const hashtag = z.string().trim().min(1).max(100).transform((s) => s.replace(/^#+/, "").replace(/\s+/g, ""));

export const PostDraft = z
  .object({
    platform: z.enum(PLATFORMS),
    connectionId: z.string().uuid().nullable(),
    title: z.string().max(LIMITS.youtubeTitle).default(""),
    caption: z.string().max(LIMITS.youtubeDescription).default(""),
    hashtags: z.array(hashtag).max(LIMITS.hashtags).default([]),
    options: z.record(z.unknown()).default({}),
    /** ISO; null = nháp. */
    scheduledAt: z.string().datetime({ offset: true }).nullable(),
    /** Người dùng đã tick ô đồng ý gửi nội dung (TikTok bắt buộc). */
    consent: z.boolean().default(false),
  })
  .superRefine((d, ctx) => {
    const opt = d.platform === "youtube" ? YoutubeOptions : d.platform === "tiktok" ? TiktokOptions : d.platform === "linkedin" ? LinkedinOptions : null;
    if (d.options.cover !== undefined && !PostCover.safeParse(d.options.cover).success)
      ctx.addIssue({ code: "custom", message: "Ảnh bìa không hợp lệ", path: ["options", "cover"] });
    if (d.options.carousel !== undefined) {
      const c = CarouselIds.safeParse(d.options.carousel);
      if (!c.success || new Set(c.data).size !== c.data.length) ctx.addIssue({ code: "custom", message: "Danh sách ảnh carousel không hợp lệ", path: ["options", "carousel"] });
    }
    if (d.options.story !== undefined && typeof d.options.story !== "boolean") ctx.addIssue({ code: "custom", message: "Tuỳ chọn Story không hợp lệ", path: ["options", "story"] });
    if (opt && !opt.safeParse(d.options).success) ctx.addIssue({ code: "custom", message: "Tuỳ chọn không hợp lệ", path: ["options"] });
    if (d.platform === "tiktok" && d.caption.length > LIMITS.tiktokCaption) ctx.addIssue({ code: "custom", message: "Caption quá dài", path: ["caption"] });
    if (d.platform === "facebook" && d.caption.length > LIMITS.facebookCaption) ctx.addIssue({ code: "custom", message: "Caption quá dài", path: ["caption"] });
    if (d.platform === "instagram" && d.caption.length > LIMITS.instagramCaption) ctx.addIssue({ code: "custom", message: "Caption quá dài", path: ["caption"] });
    if (d.platform === "linkedin" && d.caption.length > LIMITS.linkedinCaption) ctx.addIssue({ code: "custom", message: "Caption quá dài", path: ["caption"] });
  });
export type PostDraft = z.infer<typeof PostDraft>;

export const CreatePostsInput = z.object({
  videoId: z.string().uuid(),
  posts: z.array(PostDraft).min(1).max(PLATFORMS.length),
  /** true = đăng ngay (giờ = bây giờ, server chạy luôn). */
  now: z.boolean().default(false),
});

/**
 * Điều kiện để một bài được hẹn giờ/đăng (dùng ở cả giao diện lẫn máy chủ). Trả danh sách lỗi, rỗng = được.
 */
export function readinessErrors(d: Pick<PostDraft, "platform" | "connectionId" | "title" | "options" | "consent"> & Partial<Pick<PostDraft, "caption" | "hashtags">>, kind: MediaKind = "video"): string[] {
  const errs: string[] = [...contentIssues(d, kind)];
  if (!PLATFORM_MEDIA[d.platform].includes(kind)) errs.push(kind === "image" ? `${PLATFORM_NAME[d.platform]} không nhận đăng ảnh qua API` : `${PLATFORM_NAME[d.platform]} không nhận đăng video qua API`);
  if (!d.connectionId) errs.push("Chưa chọn tài khoản");
  if (isStory(d.options) && !STORY_PLATFORMS.includes(d.platform)) errs.push(`${PLATFORM_NAME[d.platform]} không có Story qua API`);
  if (isStory(d.options) && carouselOf(d.options).length) errs.push("Story không đăng được nhiều ảnh, hãy bỏ carousel hoặc bỏ Story");
  if (carouselOf(d.options).length && kind !== "image") errs.push("Carousel chỉ dùng cho bài ảnh");
  if (d.platform === "youtube" && !d.title.trim()) errs.push("YouTube cần tiêu đề");
  if (d.platform === "tiktok") {
    const o = TiktokOptions.safeParse(d.options);
    if (!o.success || !o.data.privacy_level) errs.push(kind === "image" ? "Chọn ai được xem ảnh trên TikTok" : "Chọn ai được xem video trên TikTok");
    if (o.success && o.data.brand_content_toggle && o.data.privacy_level === "SELF_ONLY")
      errs.push("Nội dung có thương hiệu không thể để chế độ Chỉ mình tôi");
    if (!d.consent) errs.push("Cần đồng ý gửi nội dung lên TikTok");
  }
  return errs;
}

/** Giới hạn ký tự của caption/mô tả (đã gồm hashtag ghép vào cuối) theo nền tảng và loại nội dung. */
export function captionLimit(platform: Platform, kind: MediaKind = "video"): number {
  if (platform === "youtube") return LIMITS.youtubeDescription;
  if (platform === "tiktok") return kind === "image" ? LIMITS.tiktokPhotoDescription : LIMITS.tiktokCaption;
  if (platform === "linkedin") return LIMITS.linkedinCaption;
  if (platform === "instagram") return LIMITS.instagramCaption;
  return LIMITS.facebookCaption;
}

/** Số hashtag tối đa: YouTube chỉ 15 (nhiều hơn thì bỏ qua TẤT CẢ hashtag), còn lại 30. */
export const hashtagLimit = (platform: Platform): number => (platform === "youtube" ? 15 : LIMITS.hashtags);

/** Nội dung vượt giới hạn của nền tảng (trước đây bị cắt âm thầm hoặc bị nền tảng từ chối). Chỉ kiểm phần có trong `d`. */
export function contentIssues(d: Pick<PostDraft, "platform" | "title" | "options"> & Partial<Pick<PostDraft, "caption" | "hashtags">>, kind: MediaKind = "video"): string[] {
  const errs: string[] = [];
  const name = PLATFORM_NAME[d.platform];
  const tags = d.hashtags ?? [];
  if (d.caption !== undefined) {
    const n = [...composeCaption(d.caption, tags)].length;
    const max = captionLimit(d.platform, kind);
    // YouTube giới hạn mô tả theo BYTE (UTF-8), tiếng Việt có dấu chiếm 2–3 byte mỗi ký tự.
    const bytes = d.platform === "youtube" ? new TextEncoder().encode(composeCaption(d.caption, tags)).length : 0;
    if (bytes > 5000) errs.push(`Mô tả và hashtag YouTube dài ${bytes} byte (chữ có dấu chiếm 2–3 byte), tối đa 5000 byte`);
    else if (n > max) errs.push(`${d.platform === "youtube" ? "Mô tả" : "Caption"} và hashtag dài ${n} ký tự, vượt giới hạn ${max} của ${name} (thừa ${n - max})`);
  }
  if (tags.length > hashtagLimit(d.platform)) errs.push(`Có ${tags.length} hashtag, ${name} chỉ cho tối đa ${hashtagLimit(d.platform)}`);
  const titleMax = d.platform === "youtube" ? LIMITS.youtubeTitle : d.platform === "tiktok" && kind === "image" ? LIMITS.tiktokPhotoTitle : 0;
  if (titleMax && d.title.length > titleMax) errs.push(`Tiêu đề dài ${d.title.length} ký tự, ${name} cho tối đa ${titleMax}`);
  if (d.platform === "youtube") {
    const used = ytTagsUsed([...(Array.isArray(d.options.tags) ? (d.options.tags as string[]) : []), ...tags]);
    if (used > YT_TAGS_MAX) errs.push(`Thẻ và hashtag YouTube dài ${used} ký tự, tối đa ${YT_TAGS_MAX}`);
  }
  return errs;
}

/** Ghép caption + hashtag thành chữ gửi đi (bỏ hashtag đã có sẵn trong caption). */
export function composeCaption(caption: string, hashtags: string[]): string {
  const have = new Set((caption.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((h) => h.slice(1).toLowerCase()));
  const extra = hashtags.map((h) => h.replace(/^#+/, "")).filter((h) => h && !have.has(h.toLowerCase())).map((h) => `#${h}`);
  // Giữ nguyên xuống dòng và dòng trống người dùng gõ (chỉ chuẩn hoá \r\n và bỏ khoảng trắng đầu/cuối cả bài).
  const body = caption.replace(/\r\n?/g, "\n").trim();
  return [body, extra.join(" ")].filter(Boolean).join("\n\n");
}

// ───────────── Giờ Việt Nam (UTC+7 cố định, không có giờ mùa hè) ─────────────
const VN_MS = 7 * 3600_000;

/** "2026-12-08T09:30" (giờ VN, ô datetime-local) → ISO UTC. Sai định dạng trả null. */
export function vnLocalToIso(local: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!m) return null;
  const t = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!) - VN_MS;
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/** ISO → "yyyy-mm-ddThh:mm" theo giờ VN (để điền ô datetime-local). */
export function isoToVnLocal(iso: string | number | Date): string {
  const d = new Date(new Date(iso).getTime() + VN_MS);
  return d.toISOString().slice(0, 16);
}

/** Ngày (yyyy-mm-dd) theo giờ VN. */
export const vnDay = (iso: string | number | Date): string => isoToVnLocal(iso).slice(0, 10);

/** Dữ liệu trả về cho giao diện. */
export interface VideoItem {
  id: string;
  /** Video hay ảnh (thư viện ảnh và thư viện video là hai danh sách riêng). */
  kind: MediaKind;
  title: string;
  note: string;
  tags: string[];
  status: "uploading" | "ready" | "failed";
  sizeBytes: number | null;
  durationSec: number | null;
  width: number | null;
  height: number | null;
  thumbnailUrl: string | null;
  createdAt: string;
  /** Trạng thái AI đọc video (lời thoại + caption soạn sẵn). */
  analysisStatus: AnalysisStatus;
  posts: { platform: Platform; status: PostStatus }[];
}

export type AnalysisStatus = "none" | "running" | "done" | "no_speech" | "failed";

export interface PostItem {
  id: string;
  videoId: string;
  videoTitle: string;
  platform: Platform;
  connectionId: string | null;
  accountName: string | null;
  title: string;
  caption: string;
  hashtags: string[];
  options: Record<string, unknown>;
  consentAt: string | null;
  scheduledAt: string | null;
  status: PostStatus;
  remoteUrl: string | null;
  publishedAt: string | null;
  attempts: number;
  lastError: string | null;
  notice: string | null;
  stats: PostStats | null;
  statsAt: string | null;
}

export interface PostStats {
  views?: number;
  likes?: number;
  comments?: number;
  shares?: number;
}

export interface AccountItem {
  id: string;
  platform: Platform;
  accountId: string;
  accountName: string | null;
  status: "active" | "revoked";
  lastError: string | null;
  /** Kênh (nhóm tài khoản của một thương hiệu) mà tài khoản thuộc về; null khi chưa chạy migration 0042. */
  channelId?: string | null;
  channelName?: string | null;
  /**
   * Mốc quyền hết hạn hẳn, phải kết nối lại (chỉ nền tảng không tự làm mới được, hiện là LinkedIn: 60 ngày). null = tự làm mới.
   */
  reconnectBy: string | null;
}

/** Một kênh: nhóm tài khoản đăng bài của cùng một thương hiệu trên nhiều nền tảng (mỗi nền tảng tối đa một tài khoản). */
export interface ChannelItem {
  id: string;
  name: string;
}
