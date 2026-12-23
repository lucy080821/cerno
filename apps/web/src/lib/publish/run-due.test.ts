import { describe, expect, it } from "vitest";
import { MAX_ATTEMPTS, checkProcessing, patchFor, publishOne, publishedAtOf, runDuePosts, type PostPatch, type RunDeps } from "./run-due";
import type { PostRow, Publisher, PublishResult } from "./publishers/types";
import type { Platform } from "./types";

const NOW = Date.UTC(2026, 11, 7, 3);
function post(p: Partial<PostRow>): PostRow {
  return {
    id: "p", workspace_id: "w", video_id: "v", platform: "youtube", connection_id: "c", title: "T", caption: "", hashtags: [], options: {},
    consent_at: null, scheduled_at: null, status: "publishing", publish_ref: null, remote_id: null, remote_url: null, attempts: 1, ...p,
  };
}
const pub = (platform: Platform, publish: () => Promise<PublishResult>, checkStatus?: () => Promise<PublishResult>): Publisher => ({ platform, publish, checkStatus });

function deps(posts: PostRow[], publishers: Partial<Record<Platform, Publisher>>, extra: Partial<RunDeps> = {}) {
  const saved: Record<string, PostPatch[]> = {};
  const d: RunDeps = {
    now: () => NOW,
    claim: async () => posts,
    video: async () => ({ id: "v", title: "", storage_path: "x", size_bytes: 1, mime: "video/mp4", duration_sec: 1 }),
    source: () => ({ size: 1, mime: "video/mp4", signedUrl: async () => "u", read: async () => new Uint8Array(1) }),
    connection: async (id) => ({ id, accountId: "acc" }),
    token: async () => "tok",
    save: async (id, patch) => void (saved[id] ??= []).push(patch),
    listProcessing: async () => [],
    listForStats: async () => [],
    publishers: publishers as Record<Platform, Publisher>,
    env: {},
    ...extra,
  };
  return { d, saved };
}

describe("patchFor", () => {
  it("lịch thử lại 5 phút → 30 phút → 2 giờ, dừng sau lần thứ 3", () => {
    const fail: PublishResult = { state: "failed", retryable: true, message: "x" };
    expect(patchFor(fail, 1, NOW).next_attempt_at).toBe(new Date(NOW + 5 * 60_000).toISOString());
    expect(patchFor(fail, 2, NOW).next_attempt_at).toBe(new Date(NOW + 30 * 60_000).toISOString());
    expect(patchFor(fail, MAX_ATTEMPTS, NOW).next_attempt_at).toBeNull();
    expect(patchFor({ ...fail, retryable: false }, 1, NOW).next_attempt_at).toBeNull();
  });
  it("retryAt (hạn mức YouTube) thắng nếu muộn hơn", () => {
    const at = NOW + 5 * 3600_000;
    expect(patchFor({ state: "failed", retryable: true, message: "q", retryAt: at }, 1, NOW).next_attempt_at).toBe(new Date(at).toISOString());
  });
  it("đăng xong xoá lỗi + thuê; đang xử lý giữ mã phiên", () => {
    expect(patchFor({ state: "published", remoteId: "r", url: "u" }, 1, NOW)).toMatchObject({ status: "published", remote_id: "r", last_error: null, lease_until: null });
    expect(patchFor({ state: "processing", publishRef: "ref" }, 1, NOW)).toMatchObject({ status: "processing", publish_ref: "ref" });
  });
});

describe("runDuePosts", () => {
  it("một nền tảng lỗi không chặn hai nền tảng còn lại", async () => {
    const { d, saved } = deps(
      [post({ id: "a", platform: "facebook" }), post({ id: "b", platform: "youtube" }), post({ id: "c", platform: "tiktok" })],
      {
        facebook: pub("facebook", async () => { throw new Error("boom"); }),
        youtube: pub("youtube", async () => ({ state: "published", remoteId: "y" })),
        tiktok: pub("tiktok", async () => ({ state: "processing", publishRef: "pid" })),
      },
    );
    const sum = await runDuePosts(d);
    expect(sum).toMatchObject({ claimed: 3, published: 1, processing: 1, retrying: 1 });
    expect(saved.a![0]).toMatchObject({ status: "failed" });
    expect(saved.b![0]).toMatchObject({ status: "published" });
    expect(saved.c![0]).toMatchObject({ status: "processing" });
  });
  it("hết giờ thì trả bài về hàng đợi, không tính lượt thử", async () => {
    let calls = 0;
    const { d, saved } = deps([post({ id: "a", attempts: 2 })], { youtube: pub("youtube", async () => (calls++, { state: "published", remoteId: "y" })) }, { deadline: NOW - 1 });
    await runDuePosts(d);
    expect(calls).toBe(0);
    expect(saved.a![0]).toMatchObject({ status: "failed", attempts: 1 });
  });
});

describe("giờ đăng ghi nhận", () => {
  const at = NOW - 4 * 60_000;
  it("bài hẹn sẵn trên nền tảng, kiểm tra sau giờ hẹn vài phút: ghi đúng giờ hẹn (không phải giờ cron quét)", async () => {
    expect(publishedAtOf({ remote_id: "yt1", scheduled_at: new Date(at).toISOString() }, NOW)).toBe(at);
    const { d, saved } = deps([], { youtube: pub("youtube", async () => ({ state: "processing", publishRef: "x" }), async () => ({ state: "published", remoteId: "yt1" })) });
    await publishOne(post({ publish_ref: "yt1", remote_id: "yt1", scheduled_at: new Date(at).toISOString() }), d);
    expect(saved.p![0]!.published_at).toBe(new Date(at).toISOString());
  });
  it("bài không hẹn sẵn (không có remote_id) hoặc kiểm tra quá muộn: ghi giờ hiện tại", () => {
    expect(publishedAtOf({ remote_id: null, scheduled_at: new Date(at).toISOString() }, NOW)).toBe(NOW);
    expect(publishedAtOf({ remote_id: "yt1", scheduled_at: new Date(NOW - 3 * 3600_000).toISOString() }, NOW)).toBe(NOW);
    expect(publishedAtOf({ remote_id: "yt1", scheduled_at: null }, NOW)).toBe(NOW);
  });
});

describe("publishOne", () => {
  it("đã có publish_ref thì CHỈ hỏi trạng thái, không tải lên lại (tránh đăng trùng)", async () => {
    let uploads = 0;
    const { d } = deps([], { tiktok: pub("tiktok", async () => (uploads++, { state: "processing", publishRef: "new" }), async () => ({ state: "published", remoteId: "r" })) });
    expect(await publishOne(post({ platform: "tiktok", publish_ref: "old" }), d)).toMatchObject({ state: "published" });
    expect(uploads).toBe(0);
  });
  it("nền tảng xác nhận lần cũ hỏng hẳn → xoá publish_ref để Thử lại tải từ đầu", async () => {
    const { d, saved } = deps([], { tiktok: pub("tiktok", async () => ({ state: "processing", publishRef: "x" }), async () => ({ state: "failed", retryable: false, message: "FAILED", publishRef: "old" })) });
    await publishOne(post({ id: "a", platform: "tiktok", publish_ref: "old" }), d);
    expect(saved.a![0]!.publish_ref).toBeNull();
  });
  it("token bị từ chối → làm mới token một lần rồi đăng lại", async () => {
    const tokens: (boolean | undefined)[] = [];
    let n = 0;
    const { d } = deps([], { youtube: pub("youtube", async () => (++n === 1 ? { state: "failed", retryable: true, auth: true, message: "401" } : { state: "published", remoteId: "y" })) }, {
      token: async (_id, force) => (tokens.push(force), "tok"),
    });
    expect(await publishOne(post({}), d)).toMatchObject({ state: "published" });
    expect(tokens).toEqual([undefined, true]);
  });
  it("kết nối bị thu hồi → lỗi không thử lại", async () => {
    const { d, saved } = deps([], { youtube: pub("youtube", async () => ({ state: "published", remoteId: "y" })) }, {
      token: async () => { throw Object.assign(new Error("x"), { code: "revoked" }); },
    });
    expect(await publishOne(post({ id: "a" }), d)).toMatchObject({ state: "failed", retryable: false });
    expect(saved.a![0]!.next_attempt_at).toBeNull();
  });
  it("tài khoản đã ngắt hoặc video đã xoá → lỗi không thử lại", async () => {
    const a = deps([], { youtube: pub("youtube", async () => ({ state: "published", remoteId: "y" })) }, { connection: async () => null });
    expect(await publishOne(post({}), a.d)).toMatchObject({ retryable: false });
    const b = deps([], { youtube: pub("youtube", async () => ({ state: "published", remoteId: "y" })) }, { video: async () => null });
    expect(await publishOne(post({}), b.d)).toMatchObject({ retryable: false });
  });
  it("bài chọn bản có phụ đề → lấy nguồn phụ đề; thiếu bản đó thì lỗi không thử lại", async () => {
    const seen: (boolean | undefined)[] = [];
    const src = (_v: unknown, o?: { subtitled?: boolean }) => (seen.push(o?.subtitled), { size: 1, mime: "video/mp4", signedUrl: async () => "u", read: async () => new Uint8Array(1) });
    const withSub = deps([], { youtube: pub("youtube", async () => ({ state: "published", remoteId: "y" })) }, {
      video: async () => ({ id: "v", title: "", storage_path: "x", size_bytes: 1, mime: "video/mp4", duration_sec: 1, subtitled_path: "w/v-sub.mp4", subtitled_size: 1 }),
      source: src,
    });
    expect(await publishOne(post({ options: { useSubtitled: true } }), withSub.d)).toMatchObject({ state: "published" });
    expect(await publishOne(post({}), withSub.d)).toMatchObject({ state: "published" });
    expect(seen).toEqual([true, false]);
    const missing = deps([], { youtube: pub("youtube", async () => ({ state: "published", remoteId: "y" })) }, { source: src });
    expect(await publishOne(post({ options: { useSubtitled: true } }), missing.d)).toMatchObject({ state: "failed", retryable: false });
  });
});

describe("checkProcessing", () => {
  it("nền tảng bỏ phiên cũ (restart) → xoá mã phiên và hẹn đăng lại; lỗi tạm khi hỏi trạng thái thì giữ mã", async () => {
    const run = async (restart: boolean) => {
      const status = async (): Promise<PublishResult> => ({ state: "failed", retryable: true, message: "x", publishRef: "old", ...(restart ? { restart } : {}) });
      const { d, saved } = deps([], { tiktok: pub("tiktok", status, status) }, { listProcessing: async () => [post({ id: "a", platform: "tiktok", status: "processing", publish_ref: "old" })] });
      await checkProcessing(d);
      return saved.a![0]!;
    };
    const next = new Date(NOW + 5 * 60_000).toISOString();
    expect(await run(true)).toMatchObject({ status: "failed", publish_ref: null, next_attempt_at: next });
    expect(await run(false)).toEqual({ next_attempt_at: next });
  });
});
