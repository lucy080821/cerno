import { videoFormat, type MediaKind, type VideoShape } from "./types";

/** Trang Cài đặt của workspace (bảng media_settings, migration 0051). Phần thuần, dùng cả API lẫn giao diện. */
export const TIME_KINDS = ["long", "short", "image"] as const;
export type TimeKind = (typeof TIME_KINDS)[number];
export const MAX_FAVORITE_TIMES = 4;

/** Ngôn ngữ caption: "video" = theo lời thoại; "" chỉ dùng ở hồ sơ riêng của kênh, nghĩa là theo hồ sơ chung. */
export type BrandLang = "vi" | "en" | "video" | "";
export interface BrandProfile {
  about: string;
  tone: string;
  use: string;
  avoid: string;
  lang: BrandLang;
  cta: string;
  hashtags: string[];
  samples: string[];
}
export interface MediaSettings {
  times: Record<TimeKind, string[]>;
  mail: { failed: boolean; expiring: boolean };
  brand: BrandProfile;
  /** Hồ sơ riêng theo mã kênh: ô để trống thì dùng hồ sơ chung. */
  channels: Record<string, BrandProfile>;
}

export const BRAND_MAX = { about: 1500, tone: 200, use: 300, avoid: 300, cta: 300, sample: 1000, samples: 3, hashtags: 10, hashtag: 60 } as const;
const MAX_CHANNELS_STORED = 50;

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

const parseTimes = (v: unknown): string[] =>
  [...new Set(list(v).filter((t): t is string => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t)))].sort().slice(0, MAX_FAVORITE_TIMES);

export function parseBrand(raw: unknown): BrandProfile {
  const r = obj(raw);
  const tags = list(r.hashtags).map((t) => text(t, BRAND_MAX.hashtag).replace(/[#\s]+/g, "")).filter(Boolean);
  return {
    about: text(r.about, BRAND_MAX.about),
    tone: text(r.tone, BRAND_MAX.tone),
    use: text(r.use, BRAND_MAX.use),
    avoid: text(r.avoid, BRAND_MAX.avoid),
    lang: r.lang === "vi" || r.lang === "en" || r.lang === "video" ? r.lang : "",
    cta: text(r.cta, BRAND_MAX.cta),
    hashtags: [...new Set(tags)].slice(0, BRAND_MAX.hashtags),
    samples: list(r.samples).map((x) => text(x, BRAND_MAX.sample)).filter(Boolean).slice(0, BRAND_MAX.samples),
  };
}

/** Nhận dữ liệu thô (DB hoặc client), trả về cài đặt hợp lệ: giá trị lạ rơi về mặc định. */
export function parseMediaSettings(raw: unknown): MediaSettings {
  const r = obj(raw);
  const times = obj(r.times);
  const mail = obj(r.mail);
  const brand = parseBrand(r.brand);
  return {
    times: { long: parseTimes(times.long), short: parseTimes(times.short), image: parseTimes(times.image) },
    mail: { failed: mail.failed !== false, expiring: mail.expiring !== false },
    brand: { ...brand, lang: brand.lang || "video" },
    channels: Object.fromEntries(
      Object.entries(obj(r.channels))
        .filter(([id]) => /^[0-9a-f-]{36}$/i.test(id))
        .slice(0, MAX_CHANNELS_STORED)
        .map(([id, b]) => [id, parseBrand(b)]),
    ),
  };
}

/** Hồ sơ dùng khi viết caption cho một kênh: ô nào kênh có thì dùng của kênh, còn lại lấy hồ sơ chung. */
export function brandFor(s: MediaSettings, channelId: string | null | undefined): BrandProfile {
  const own = channelId ? s.channels[channelId] : undefined;
  if (!own) return s.brand;
  const filled = Object.entries(own).filter(([, v]) => v.length > 0);
  return { ...s.brand, ...(Object.fromEntries(filled) as Partial<BrandProfile>) };
}

/** Ngôn ngữ viết caption: hồ sơ chọn cố định thì theo đó, không thì theo lời thoại, không có lời thoại thì `fallback`. */
export function captionLang(b: BrandProfile, spoken: string | null | undefined, fallback: "vi" | "en"): "vi" | "en" {
  if (b.lang === "vi" || b.lang === "en") return b.lang;
  return spoken ? (spoken === "en" ? "en" : "vi") : fallback;
}

export const timeKind = (kind: MediaKind, v: VideoShape): TimeKind => (kind === "image" ? "image" : videoFormat(v));
