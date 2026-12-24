import { carouselOf, coverOf, type Platform, type PostStats } from "./types";
import type { PostRow, Publisher, PublishResult, VideoRow, VideoSource } from "./publishers/types";

/**
 * Lõi chạy theo lịch của tính năng Đăng bài (thuần, mọi thứ bên ngoài đi qua `deps` nên test được).
 * - `runDuePosts`: nhận bài đến hạn (`claim_due_posts`, có thuê 20 phút nên hai lượt chạy chồng không đăng trùng) → lấy token → đăng.
 * - `checkProcessing`: bài nền tảng còn đang xử lý → hỏi lại trạng thái.
 * - `syncPostStats`: kéo số liệu của bài đã đăng trong 30 ngày, mỗi bài tối đa 1 lần/giờ (nút "Cập nhật ngay": 1 lần/phút).
 * Mỗi bài xử lý độc lập (try/catch riêng): một nền tảng lỗi không ảnh hưởng hai nền tảng còn lại. Xử lý tuần tự cho nhẹ máy chủ.
 */
export const RETRY_DELAYS_MS = [5 * 60_000, 30 * 60_000, 2 * 3600_000];
export const MAX_ATTEMPTS = 3;
/** Nền tảng xử lý quá lâu thì coi là lỗi. */
export const PROCESSING_TIMEOUT_MS = 3 * 3600_000;
export const STATS_EVERY_MS = 3600_000;
export const STATS_WINDOW_MS = 30 * 86400_000;

export interface PostPatch {
  status?: string;
  publish_ref?: string | null;
  remote_id?: string | null;
  remote_url?: string | null;
  published_at?: string | null;
  next_attempt_at?: string | null;
  lease_until?: string | null;
  last_error?: string | null;
  notice?: string | null;
  stats?: PostStats | null;
  stats_at?: string | null;
  attempts?: number;
}

export interface Connection {
  id: string;
  accountId: string;
}

export interface RunDeps {
  now(): number;
  claim(limit: number): Promise<PostRow[]>;
  video(id: string): Promise<VideoRow | null>;
  /** `subtitled` = bài chọn đăng bản có phụ đề. */
  source(video: VideoRow, opts?: { subtitled?: boolean }): VideoSource | null;
  /** Đọc ảnh bìa JPEG theo đường dẫn trong bucket (null = không đọc được). */
  cover?(path: string): Promise<Uint8Array | null>;
  connection(id: string): Promise<Connection | null>;
  /** Access token còn hạn; `force` = bỏ token đang giữ, làm mới. Ném lỗi có `code === "revoked"` khi người dùng đã thu hồi quyền. */
  token(connectionId: string, force?: boolean): Promise<string>;
  save(postId: string, patch: PostPatch): Promise<void>;
  listProcessing(limit: number): Promise<PostRow[]>;
  listForStats(limit: number, since: number, staleBefore: number): Promise<PostRow[]>;
  publishers: Record<Platform, Publisher>;
  env: Record<string, string | undefined>;
  /** Ngừng nhận bài mới sau mốc này (ms) để route kịp trả lời trước `maxDuration`. */
  deadline?: number;
}

export interface RunSummary {
  claimed: number;
  published: number;
  processing: number;
  failed: number;
  retrying: number;
}

const iso = (ms: number) => new Date(ms).toISOString();

/** Bài đã hẹn giờ trên nền tảng được kiểm ngay sau giờ hẹn: coi là đăng đúng giờ hẹn (không phải lúc cron quét tới). */
const NATIVE_GRACE_MS = 30 * 60_000;

/**
 * Thời điểm ghi vào `published_at`. Bài hẹn giờ sẵn trên YouTube/Facebook (có `remote_id` từ lúc hẹn) do nền tảng tự công khai đúng giờ,
 * còn Cerno chỉ biết khi kiểm tra sau đó; ghi giờ kiểm tra sẽ làm bài trông như đăng trễ vài phút. Các bài khác ghi giờ hiện tại.
 */
export function publishedAtOf(post: Pick<PostRow, "remote_id" | "scheduled_at">, now: number): number {
  const at = post.scheduled_at ? Date.parse(post.scheduled_at) : NaN;
  if (post.remote_id && Number.isFinite(at) && at <= now && now - at <= NATIVE_GRACE_MS) return at;
  return now;
}

/** Kết quả đăng → bản vá cột (hàm thuần). `attempts` = số lần đã thử, tính cả lần này. */
export function patchFor(r: PublishResult, attempts: number, now: number): PostPatch {
  if (r.state === "scheduled") return scheduledPatch(r);
  if (r.state === "published")
    return {
      status: "published",
      remote_id: r.remoteId,
      remote_url: r.url ?? null,
      published_at: iso(now),
      ...(r.publishRef ? { publish_ref: r.publishRef } : {}),
      // Không có ghi chú mới (vd Facebook xong sau khi hỏi trạng thái) thì giữ ghi chú cũ (vd lỗi ảnh bìa).
      ...(r.notice !== undefined ? { notice: r.notice } : {}),
      last_error: null,
      lease_until: null,
      next_attempt_at: null,
    };
  if (r.state === "processing")
    return {
      status: "processing",
      publish_ref: r.publishRef,
      ...(r.notice !== undefined ? { notice: r.notice } : {}),
      last_error: null,
      lease_until: null,
      next_attempt_at: iso(now + 60_000),
    };
  const canRetry = r.retryable && attempts < MAX_ATTEMPTS;
  const delay = RETRY_DELAYS_MS[Math.min(Math.max(attempts, 1), RETRY_DELAYS_MS.length) - 1]!;
  return {
    status: "failed",
    last_error: r.message.slice(0, 500),
    lease_until: null,
    next_attempt_at: canRetry ? iso(Math.max(r.retryAt ?? 0, now + delay)) : null,
    ...(r.publishRef ? { publish_ref: r.publishRef } : {}),
  };
}

/** Đã hẹn được trên nền tảng: bài vẫn "scheduled" (tới giờ claim_due_posts nhận và chỉ hỏi trạng thái nhờ `publish_ref`). */
function scheduledPatch(r: Extract<PublishResult, { state: "scheduled" }>): PostPatch {
  return {
    status: "scheduled",
    publish_ref: r.publishRef,
    remote_id: r.remoteId,
    remote_url: r.url ?? null,
    notice: r.notice ?? null,
    last_error: null,
    lease_until: null,
    next_attempt_at: null,
    attempts: 0,
  };
}

/**
 * Bản vá sau lần thử hẹn giờ trên nền tảng (hàm thuần). Không hẹn được thì KHÔNG coi là lỗi: bài quay về "scheduled" như cũ để
 * Cerno tự đăng lúc tới giờ, kèm ghi chú lý do.
 */
export function nativePatch(r: PublishResult, platform: Platform, attempts: number, now: number): PostPatch {
  if (r.state === "scheduled") return scheduledPatch(r);
  if (r.state !== "failed") return patchFor(r, attempts, now);
  return {
    status: "scheduled",
    publish_ref: null,
    remote_id: null,
    remote_url: null,
    last_error: null,
    lease_until: null,
    next_attempt_at: null,
    attempts: 0,
    notice: `Chưa hẹn giờ được trên ${PLATFORM_NAME[platform]} (${r.message.slice(0, 300)}) Cerno sẽ tự đăng lúc tới giờ.`,
  };
}

const isRevoked = (e: unknown) => !!e && typeof e === "object" && (e as { code?: string }).code === "revoked";
const errMessage = (e: unknown, platform: Platform) =>
  isRevoked(e) ? `Kết nối ${PLATFORM_NAME[platform]} đã bị thu hồi, hãy kết nối lại.` : `Không lấy được quyền truy cập ${PLATFORM_NAME[platform]}, sẽ thử lại.`;
const PLATFORM_NAME: Record<Platform, string> = { facebook: "Facebook", youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram", linkedin: "LinkedIn" };

/** Tên tài khoản dùng dựng link (TikTok lưu username vào options lúc soạn bài). */
const linkAccount = (post: PostRow, conn: Connection): string =>
  post.platform === "tiktok" && typeof post.options?.username === "string" ? (post.options.username as string) : conn.accountId;

/** Đăng MỘT bài đã nhận (đã ở trạng thái publishing). Trả kết quả cuối cùng đã ghi. */
export async function publishOne(post: PostRow, deps: RunDeps, opts: { scheduleAt?: number | null } = {}): Promise<PublishResult> {
  const now = deps.now();
  const scheduleAt = opts.scheduleAt ?? null;
  const patchOf = (r: PublishResult, at: number) => (scheduleAt ? nativePatch(r, post.platform, post.attempts, at) : patchFor(r, post.attempts, at));
  const fail = async (message: string, retryable: boolean): Promise<PublishResult> => {
    const r: PublishResult = { state: "failed", retryable, message };
    await deps.save(post.id, patchOf(r, now));
    return r;
  };
  const publisher = deps.publishers[post.platform];
  if (!publisher) return fail("Nền tảng không được hỗ trợ.", false);
  if (!post.connection_id) return fail("Chưa chọn tài khoản để đăng.", false);
  const conn = await deps.connection(post.connection_id);
  if (!conn) return fail("Tài khoản đăng bài đã bị ngắt kết nối. Hãy chọn tài khoản khác.", false);

  let token: string;
  try {
    token = await deps.token(conn.id);
  } catch (e) {
    return fail(errMessage(e, post.platform), !isRevoked(e));
  }

  // Đã có phiên trên nền tảng (lần trước lỗi sau khi gửi): chỉ hỏi trạng thái, KHÔNG upload lại để tránh đăng hai lần.
  if (post.publish_ref && publisher.checkStatus && !scheduleAt) {
    const r = await publisher.checkStatus({ post, accessToken: token, accountId: linkAccount(post, conn), env: deps.env });
    const patch = patchFor(r, post.attempts, now);
    if (r.state === "published") patch.published_at = iso(publishedAtOf(post, now));
    // Nền tảng xác nhận lần đăng đó đã hỏng hẳn: bỏ mã phiên để lần "Thử lại" sau tải lên từ đầu (không còn nguy cơ đăng trùng).
    if (r.state === "failed" && (!r.retryable || r.restart)) patch.publish_ref = null;
    await deps.save(post.id, patch);
    return r;
  }

  const video = await deps.video(post.video_id);
  const wantsSubtitled = post.options?.useSubtitled === true;
  if (video && wantsSubtitled && !video.subtitled_path) return fail("Bản video có phụ đề không còn nữa. Hãy in phụ đề lại hoặc bỏ chọn \"Dùng bản có phụ đề\" rồi thử lại.", false);
  const source = video ? deps.source(video, { subtitled: wantsSubtitled }) : null;
  if (!video || !source) return fail(video?.kind === "image" ? "Không tìm thấy file ảnh (có thể đã bị xoá)." : "Không tìm thấy file video (có thể đã bị xoá).", false);

  // Carousel: nạp các ảnh phụ theo đúng thứ tự; thiếu một ảnh (đã xoá khỏi thư viện) thì báo lỗi, không đăng thiếu.
  const extra: VideoSource[] = [];
  for (const id of carouselOf(post.options)) {
    const ev = await deps.video(id);
    const es = ev && ev.kind === "image" ? deps.source(ev) : null;
    if (!es) return fail("Một ảnh trong carousel không còn trong thư viện. Hãy bỏ ảnh đó khỏi bài rồi thử lại.", false);
    extra.push(es);
  }
  const coverPath = coverOf(post.options)?.path;
  const cover = coverPath && deps.cover ? () => deps.cover!(coverPath) : null;
  let r = await publisher.publish({ post, video, accessToken: token, accountId: conn.accountId, file: source, extra, cover, env: deps.env, scheduleAt });
  if (r.state === "failed" && r.auth && !r.publishRef) {
    try {
      token = await deps.token(conn.id, true);
      r = await publisher.publish({ post, video, accessToken: token, accountId: conn.accountId, file: source, extra, cover, env: deps.env, scheduleAt });
    } catch (e) {
      r = { state: "failed", retryable: !isRevoked(e), message: errMessage(e, post.platform) };
    }
  }
  // Facebook/TikTok trả "processing": hỏi trạng thái ngay một lần (video ngắn thường xong rất nhanh).
  await deps.save(post.id, patchOf(r, deps.now()));
  return r;
}

/**
 * Thao tác trên video đã hẹn ở nền tảng (đổi giờ hoặc xoá). Trả null nếu được (hoặc bài không có gì trên nền tảng), câu lỗi nếu không.
 * Lỗi lấy token cũng trả câu lỗi: người gọi KHÔNG được coi video trên nền tảng đã đổi/xoá.
 */
export async function remoteAction(
  post: Pick<PostRow, "platform" | "connection_id" | "publish_ref"> & Partial<PostRow>,
  deps: Pick<RunDeps, "publishers" | "connection" | "token" | "env">,
  action: { kind: "remove" } | { kind: "reschedule"; at: number; post: PostRow },
): Promise<string | null> {
  if (!post.publish_ref) return null;
  const publisher = deps.publishers[post.platform];
  const fn = action.kind === "remove" ? publisher?.remove : publisher?.reschedule;
  const name = PLATFORM_NAME[post.platform];
  if (!fn) return `${name} không hỗ trợ thao tác này.`;
  const conn = post.connection_id ? await deps.connection(post.connection_id) : null;
  if (!conn) return `Tài khoản ${name} đã bị ngắt kết nối nên không sửa được video đã hẹn. Hãy làm trên ${name}.`;
  const run = async (force: boolean) => {
    const accessToken = await deps.token(conn.id, force);
    return action.kind === "remove"
      ? publisher!.remove!({ ref: post.publish_ref!, accessToken, env: deps.env })
      : publisher!.reschedule!({ ref: post.publish_ref!, accessToken, env: deps.env, at: action.at, post: action.post });
  };
  try {
    return await run(false);
  } catch (e) {
    return errMessage(e, post.platform);
  }
}

export async function runDuePosts(deps: RunDeps, limit = 10): Promise<RunSummary> {
  const sum: RunSummary = { claimed: 0, published: 0, processing: 0, failed: 0, retrying: 0 };
  const posts = await deps.claim(limit);
  sum.claimed = posts.length;
  for (const post of posts) {
    if (deps.deadline && deps.now() > deps.deadline) {
      // Hết giờ: trả bài về hàng đợi ngay (không chờ hết thuê 20 phút).
      await deps.save(post.id, { status: "failed", lease_until: null, next_attempt_at: iso(deps.now()), last_error: "Lượt chạy hết giờ, sẽ đăng ở lượt sau.", attempts: Math.max(0, post.attempts - 1) }).catch(() => undefined);
      continue;
    }
    try {
      const r = await publishOne(post, deps);
      if (r.state === "published") sum.published++;
      else if (r.state === "processing" || r.state === "scheduled") sum.processing++;
      else if (r.retryable && post.attempts < MAX_ATTEMPTS) sum.retrying++;
      else sum.failed++;
    } catch {
      sum.retrying++;
      await deps
        .save(post.id, patchFor({ state: "failed", retryable: true, message: "Lỗi không mong muốn khi đăng, sẽ thử lại." }, post.attempts, deps.now()))
        .catch(() => undefined);
    }
  }
  return sum;
}

export async function checkProcessing(deps: RunDeps, limit = 20): Promise<{ checked: number; published: number; failed: number }> {
  const out = { checked: 0, published: 0, failed: 0 };
  for (const post of await deps.listProcessing(limit)) {
    if (deps.deadline && deps.now() > deps.deadline) break;
    out.checked++;
    try {
      const publisher = deps.publishers[post.platform];
      const conn = post.connection_id ? await deps.connection(post.connection_id) : null;
      if (!publisher?.checkStatus || !conn) {
        await deps.save(post.id, patchFor({ state: "failed", retryable: false, message: "Không kiểm được trạng thái bài đăng." }, MAX_ATTEMPTS, deps.now()));
        out.failed++;
        continue;
      }
      const token = await deps.token(conn.id);
      let r = await publisher.checkStatus({ post, accessToken: token, accountId: linkAccount(post, conn), env: deps.env });
      const started = Date.parse(post.scheduled_at ?? post.created_at ?? "") || deps.now();
      if (r.state === "processing" && deps.now() - started > PROCESSING_TIMEOUT_MS)
        r = { state: "failed", retryable: false, message: "Nền tảng xử lý video quá lâu. Hãy kiểm tra trên ứng dụng của nền tảng.", publishRef: post.publish_ref };
      // Lỗi khi kiểm trạng thái không làm mất lượt thử đăng.
      if (r.state === "failed" && r.retryable && !r.restart) {
        await deps.save(post.id, { next_attempt_at: iso(deps.now() + 5 * 60_000) });
        continue;
      }
      // Nền tảng đã bỏ phiên cũ (chưa đăng): bỏ mã phiên để lần thử lại gửi từ đầu.
      if (r.state === "failed" && r.restart) {
        await deps.save(post.id, { ...patchFor(r, post.attempts, deps.now()), publish_ref: null });
        out.failed++;
        continue;
      }
      const patch = patchFor(r, MAX_ATTEMPTS, deps.now());
      if (r.state === "published") patch.published_at = iso(publishedAtOf(post, deps.now()));
      await deps.save(post.id, patch);
      if (r.state === "published") out.published++;
      else if (r.state === "failed") out.failed++;
    } catch {
      await deps.save(post.id, { next_attempt_at: iso(deps.now() + 5 * 60_000) }).catch(() => undefined);
    }
  }
  return out;
}

export async function syncPostStats(deps: RunDeps, limit = 100, everyMs = STATS_EVERY_MS): Promise<{ updated: number }> {
  const now = deps.now();
  const posts = await deps.listForStats(limit, now - STATS_WINDOW_MS, now - everyMs);
  // Gộp theo (nền tảng, tài khoản) để gọi API theo lô.
  const groups = new Map<string, PostRow[]>();
  for (const p of posts) {
    if (!p.remote_id || !p.connection_id) continue;
    const k = `${p.platform}|${p.connection_id}`;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  let updated = 0;
  for (const group of groups.values()) {
    if (deps.deadline && deps.now() > deps.deadline) break;
    const first = group[0]!;
    const publisher = deps.publishers[first.platform];
    if (!publisher?.fetchStats) continue;
    try {
      const token = await deps.token(first.connection_id!);
      const stats = await publisher.fetchStats({ posts: group, accessToken: token, env: deps.env });
      for (const p of group) {
        const s = stats.get(p.remote_id!);
        // Không lấy được vẫn ghi mốc để không gọi lại liên tục.
        await deps.save(p.id, s ? { stats: s, stats_at: iso(now) } : { stats_at: iso(now) });
        if (s) updated++;
      }
    } catch {
      /* token lỗi: bỏ qua lượt này */
    }
  }
  return { updated };
}
