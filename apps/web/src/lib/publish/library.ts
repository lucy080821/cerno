import { videoFormat, type PostStatus, type VideoFormat, type VideoItem } from "./types";

/**
 * Logic thuần của Thư viện video kiểu "bộ sưu tập ảnh in": trạng thái tổng của một video, gom video cùng thẻ thành chồng,
 * kích thước ảnh in theo tỉ lệ thật và tách màu chủ đạo của ảnh bìa. Không phụ thuộc trình duyệt (có test).
 */

export type LibraryState = "uploading" | "failed" | "working" | "scheduled" | "published" | "draft" | "none";
export type LibraryFilter = "all" | "unposted" | "scheduled" | "published" | "failed";

/** Trạng thái tổng của một video, ưu tiên điều cần chú ý: lỗi > đang đăng > có lịch > đã đăng > nháp > chưa đăng. */
export function videoState(v: Pick<VideoItem, "status" | "posts">): LibraryState {
  if (v.status === "uploading") return "uploading";
  const st = v.posts.map((p) => p.status);
  if (st.includes("failed")) return "failed";
  if (st.some((s) => s === "publishing" || s === "processing")) return "working";
  if (st.includes("scheduled")) return "scheduled";
  if (st.includes("published")) return "published";
  if (st.includes("draft")) return "draft";
  return "none";
}

/** Còn bài nền tảng chưa xử lý xong: giao diện cần hỏi lại trạng thái. */
export const hasWorking = (vs: Pick<VideoItem, "posts">[]): boolean => vs.some((v) => v.posts.some((p) => p.status === "publishing" || p.status === "processing"));

/** Dấu vết trạng thái bài đăng của cả thư viện: khác nhau nghĩa là có bài vừa đổi trạng thái (không phụ thuộc thứ tự). */
export const postsKey = (vs: Pick<VideoItem, "id" | "posts">[]): string =>
  vs.flatMap((v) => v.posts.map((p) => `${v.id}:${p.platform}:${p.status}`)).sort().join("|");

export const publishedCount = (v: Pick<VideoItem, "posts">): number => v.posts.filter((p) => p.status === "published").length;

export function matchesFilter(v: Pick<VideoItem, "status" | "posts">, f: LibraryFilter): boolean {
  const st: PostStatus[] = v.posts.map((p) => p.status);
  if (f === "unposted") return st.length === 0 || st.every((x) => x === "draft" || x === "canceled");
  if (f === "scheduled") return st.includes("scheduled");
  if (f === "published") return st.includes("published");
  if (f === "failed") return st.includes("failed");
  return true;
}

/** Bỏ dấu + chữ thường để tìm kiếm. */
export const fold = (s: string): string =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "d").toLowerCase().trim();

export type LibraryItem = { kind: "video"; video: VideoItem } | { kind: "stack"; tag: string; videos: VideoItem[] };

/**
 * Gom video theo thẻ ĐẦU TIÊN của nó: thẻ có từ `min` video trở lên thành một chồng, đặt ở vị trí video mới nhất của chồng
 * (danh sách vào đã xếp mới nhất trước). Video không có thẻ hoặc thẻ chỉ có một video thì đứng riêng.
 */
export function groupLibrary(videos: VideoItem[], min = 2): LibraryItem[] {
  const byTag = new Map<string, VideoItem[]>();
  for (const v of videos) {
    const t = v.tags[0];
    if (!t) continue;
    const list = byTag.get(t);
    if (list) list.push(v);
    else byTag.set(t, [v]);
  }
  const out: LibraryItem[] = [];
  const placed = new Set<string>();
  for (const v of videos) {
    const t = v.tags[0];
    const group = t ? byTag.get(t) : undefined;
    if (t && group && group.length >= min) {
      if (placed.has(t)) continue;
      placed.add(t);
      out.push({ kind: "stack", tag: t, videos: group });
    } else out.push({ kind: "video", video: v });
  }
  return out;
}

/** Kích thước ảnh in (px) giữ đúng tỉ lệ khung hình: cạnh dài = `long`. Không rõ kích thước thì coi là video dọc 9:16. */
export function printSize(width: number | null, height: number | null, long: number): { w: number; h: number } {
  const ratio = width && height && width > 0 && height > 0 ? width / height : 9 / 16;
  const r = Math.min(Math.max(ratio, 0.4), 2.4);
  return r >= 1 ? { w: long, h: Math.round(long / r) } : { w: Math.round(long * r), h: long };
}

/**
 * Tỉ lệ (rộng / cao) cho khung xem trước video/ảnh: theo kích thước thật của file để video ngang không bị nhét vào khung dọc
 * (thừa hai dải đen). Kẹp trong 9:16 … 16:9 để khung không quá cao hay quá dẹt; chưa rõ kích thước thì coi là video dọc 9:16.
 */
export function previewRatio(width: number | null | undefined, height: number | null | undefined): number {
  if (!width || !height || width <= 0 || height <= 0) return 9 / 16;
  return Math.min(Math.max(width / height, 9 / 16), 16 / 9);
}

/** Tỉ lệ khung hình dễ đọc: 9:16, 16:9, 1:1, 4:5... (gần đúng trong 2%), không khớp thì trả null. */
export function aspectLabel(width: number | null, height: number | null): string | null {
  if (!width || !height) return null;
  const r = width / height;
  for (const [a, b] of [[9, 16], [16, 9], [1, 1], [4, 5], [5, 4], [3, 4], [4, 3], [2, 3], [3, 2]] as const)
    if (Math.abs(r - a / b) / (a / b) < 0.02) return `${a}:${b}`;
  return null;
}

/**
 * Tách tối đa `n` màu chủ đạo từ điểm ảnh RGBA (ảnh thu nhỏ): gom màu theo ô 4 bit mỗi kênh, lấy các ô nhiều điểm nhất,
 * bỏ màu quá giống màu đã chọn. Điểm ảnh trong suốt bị bỏ qua. Trả mã hex, xếp theo độ sáng (tối → sáng).
 */
export function paletteOf(rgba: ArrayLike<number>, n = 6): string[] {
  const buckets = new Map<number, { c: number; r: number; g: number; b: number }>();
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if ((rgba[i + 3] ?? 0) < 128) continue;
    const r = rgba[i] ?? 0;
    const g = rgba[i + 1] ?? 0;
    const b = rgba[i + 2] ?? 0;
    const k = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const e = buckets.get(k);
    if (e) {
      e.c++;
      e.r += r;
      e.g += g;
      e.b += b;
    } else buckets.set(k, { c: 1, r, g, b });
  }
  const ranked = [...buckets.values()].sort((a, b) => b.c - a.c).map((e) => [e.r / e.c, e.g / e.c, e.b / e.c] as const);
  const picked: (readonly [number, number, number])[] = [];
  for (const c of ranked) {
    if (picked.length >= n) break;
    if (picked.every((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) > 40)) picked.push(c);
  }
  const lum = (c: readonly [number, number, number]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const hex = (x: number) => Math.round(x).toString(16).padStart(2, "0");
  return picked.sort((a, b) => lum(a) - lum(b)).map((c) => `#${hex(c[0])}${hex(c[1])}${hex(c[2])}`);
}

/** Thời gian tương đối kiểu "3 ngày trước" (chữ tiếng Việt, có bản dịch mẫu `{0} … trước`). */
export function timeAgo(iso: string, now: number = Date.now()): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const min = Math.max(0, Math.floor((now - t) / 60_000));
  if (min < 1) return "Vừa xong";
  if (min < 60) return `${min} phút trước`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} giờ trước`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d} ngày trước`;
  const m = Math.floor(d / 30);
  if (m < 12) return `${m} tháng trước`;
  return `${Math.floor(m / 12)} năm trước`;
}

/** Các thẻ và số video của mỗi thẻ, nhiều video trước, cùng số thì theo tên. */
export function tagCounts(videos: Pick<VideoItem, "tags">[]): { tag: string; count: number }[] {
  const m = new Map<string, number>();
  for (const v of videos) for (const t of new Set(v.tags)) m.set(t, (m.get(t) ?? 0) + 1);
  return [...m].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, "vi"));
}

export type LibrarySort = "new" | "old" | "name" | "size" | "manual";

export function sortVideos<T extends Pick<VideoItem, "id" | "title" | "createdAt" | "sizeBytes">>(videos: T[], sort: LibrarySort, order: string[] = []): T[] {
  const out = [...videos];
  if (sort === "manual") return applyOrder(out, order);
  if (sort === "new") out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  else if (sort === "old") out.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  else if (sort === "name") out.sort((a, b) => a.title.localeCompare(b.title, "vi"));
  else out.sort((a, b) => (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0));
  return out;
}

/** Xếp theo thứ tự người dùng đã kéo (danh sách id). Mục chưa có trong danh sách (mới tải lên) đứng đầu, mới nhất trước. */
export function applyOrder<T extends { id: string; createdAt: string }>(items: T[], order: string[]): T[] {
  const idx = new Map(order.map((id, i) => [id, i]));
  const known = items.filter((x) => idx.has(x.id)).sort((a, b) => idx.get(a.id)! - idx.get(b.id)!);
  const fresh = items.filter((x) => !idx.has(x.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return [...fresh, ...known];
}

/** Đưa `id` tới ngay TRƯỚC `before` (hoặc xuống cuối nếu `before` null) trong danh sách id; trả danh sách mới. */
export function moveBefore(ids: string[], id: string, before: string | null): string[] {
  if (id === before) return ids;
  const rest = ids.filter((x) => x !== id);
  const at = before === null ? rest.length : rest.indexOf(before);
  if (at < 0) return ids;
  rest.splice(at, 0, id);
  return rest;
}

/** Lọc theo nền tảng: video có bài (bất kỳ trạng thái nào trừ đã huỷ) trên nền tảng đó. "" = mọi video. */
export function onPlatform(v: Pick<VideoItem, "posts">, platform: string): boolean {
  return !platform || v.posts.some((p) => p.platform === platform && p.status !== "canceled");
}

/**
 * Bảng màu thẻ (dịu, quanh màu logo). CHỈ THÊM VÀO CUỐI: màu người dùng chọn được lưu bằng số thứ tự trong bảng này.
 */
export const TAG_COLORS = ["#2563eb", "#19c3b1", "#f59e0b", "#ec4899", "#3b82f6", "#22c55e", "#a855f7", "#ef4444", "#64748b", "#0ea5e9"] as const;
/** Màu người dùng chọn cho từng thẻ: tên thẻ → số thứ tự trong `TAG_COLORS`, hoặc màu tự chọn dạng `#rrggbb`. */
export type TagColorValue = number | string;
export type TagColorMap = Record<string, TagColorValue>;
const HEX_RE = /^#[0-9a-f]{6}$/;
export const MAX_TAG_COLORS = 80;

/** Màu của một thẻ: màu người dùng đã chọn, không có thì màu ổn định tính từ tên. */
export function tagColor(tag: string, custom?: TagColorMap | null): string {
  const picked = custom?.[tag];
  if (typeof picked === "string" && HEX_RE.test(picked)) return picked;
  if (typeof picked === "number" && TAG_COLORS[picked]) return TAG_COLORS[picked];
  return TAG_COLORS[defaultTagColorIndex(tag)]!;
}

/** Màu mặc định (khi chưa chọn) của một thẻ, chỉ trong 8 màu đầu để thẻ cũ giữ nguyên màu như trước. */
export function defaultTagColorIndex(tag: string): number {
  let h = 0;
  for (const ch of tag) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return h % 8;
}

/** Làm sạch bảng màu đọc từ tài khoản/trình duyệt (người dùng tự sửa được): chỉ giữ tên ≤ 40 ký tự và số thứ tự hợp lệ, tối đa 80 thẻ. */
export function cleanTagColors(raw: unknown): TagColorMap {
  const out: TagColorMap = Object.create(null);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  let n = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (n >= MAX_TAG_COLORS) break;
    if (!k || k.length > 40) continue;
    if (typeof v === "string") {
      const hex = v.toLowerCase();
      if (!HEX_RE.test(hex)) continue;
      out[k] = hex;
    } else if (typeof v === "number" && Number.isInteger(v) && v >= 0 && v < TAG_COLORS.length) out[k] = v;
    else continue;
    n++;
  }
  return out;
}

/** Video ngắn (Short/Reel) hay video dài: dùng chung quy tắc với bộ đăng bài (`videoFormat` ở types.ts). */
export { SHORT_MAX_SEC } from "./types";
export type VideoKind = VideoFormat;
export const videoKind = (v: Pick<VideoItem, "durationSec" | "width" | "height">): VideoKind => videoFormat(v);

/** Tách mục tạo trong tháng hiện tại (giờ VN) và các tháng trước, giữ thứ tự. */
export function splitThisMonth<T extends { createdAt: string }>(items: T[], now = Date.now()): { current: T[]; older: T[] } {
  const month = (t: number) => new Date(t + 7 * 3600_000).toISOString().slice(0, 7);
  const cur = month(now);
  const isOld = (v: T) => month(new Date(v.createdAt).getTime()) < cur;
  return { current: items.filter((v) => !isOld(v)), older: items.filter(isOld) };
}

export type GroupBy = "" | "week" | "month" | "year";

/** Gom theo tuần (thứ Hai đầu tuần)/tháng/năm của ngày tạo, giờ VN; giữ thứ tự xuất hiện đầu tiên. */
export function groupByPeriod<T extends { createdAt: string }>(items: T[], by: GroupBy): { key: string; label: string; items: T[] }[] {
  if (!by) return [{ key: "", label: "", items }];
  const out = new Map<string, { key: string; label: string; items: T[] }>();
  const p2 = (n: number) => String(n).padStart(2, "0");
  for (const v of items) {
    const d = new Date(new Date(v.createdAt).getTime() + 7 * 3600_000);
    let key: string;
    let label: string;
    if (by === "year") { key = `${d.getUTCFullYear()}`; label = `Năm ${key}`; }
    else if (by === "month") { key = `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}`; label = `Tháng ${p2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`; }
    else {
      const mon = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86400_000);
      const sun = new Date(mon.getTime() + 6 * 86400_000);
      key = mon.toISOString().slice(0, 10);
      label = `Tuần ${p2(mon.getUTCDate())}/${p2(mon.getUTCMonth() + 1)} – ${p2(sun.getUTCDate())}/${p2(sun.getUTCMonth() + 1)}/${sun.getUTCFullYear()}`;
    }
    const g = out.get(key) ?? { key, label, items: [] };
    g.items.push(v);
    out.set(key, g);
  }
  return [...out.values()];
}
