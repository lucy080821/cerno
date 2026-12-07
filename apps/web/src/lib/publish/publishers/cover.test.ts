import { describe, expect, it } from "vitest";
import { PostDraft, coverOf } from "../types";
import { publishOne, type RunDeps } from "../run-due";
import { facebookPublisher } from "./facebook";
import { coverTimestamp, tiktokPublisher } from "./tiktok";
import type { PostRow, VideoRow, VideoSource } from "./types";
import { youtubePublisher } from "./youtube";

const W = "11111111-1111-1111-1111-111111111111";
const V = "22222222-2222-2222-2222-222222222222";
const PATH = `${W}/covers/${V}-0a1b2c3d.jpg`;
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const post = (p: Partial<PostRow> = {}): PostRow => ({
  id: "p1", workspace_id: W, video_id: V, platform: "youtube", connection_id: "c", title: "Video", caption: "", hashtags: [],
  options: {}, consent_at: null, scheduled_at: null, status: "publishing", publish_ref: null, remote_id: null, remote_url: null, attempts: 1, ...p,
});
const video: VideoRow = { id: V, title: "Video", storage_path: "x", size_bytes: 20, mime: "video/mp4", duration_sec: 12 };
const file: VideoSource = { size: 20, mime: "video/mp4", signedUrl: async () => "https://signed/v", read: async (a, b) => new Uint8Array(b - a) };
const env = { META_GRAPH_VERSION: "v25.0" };
const jpeg = async () => new Uint8Array([0xff, 0xd8, 0xff]);

function fake(handler: (url: string, init?: RequestInit) => Response) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const f = (async (url: string, init?: RequestInit) => (calls.push({ url, init }), handler(url, init))) as unknown as typeof fetch;
  return { f, calls };
}

describe("ảnh bìa: dữ liệu", () => {
  it("coverOf chỉ nhận đường dẫn đúng dạng hoặc mốc thời gian", () => {
    expect(coverOf({ cover: { path: PATH, timeMs: 1500 } })).toEqual({ path: PATH, timeMs: 1500 });
    expect(coverOf({ cover: { timeMs: 0 } })).toEqual({ timeMs: 0 });
    expect(coverOf({ cover: { path: "../../etc/passwd" } })).toBeNull();
    expect(coverOf({ cover: {} })).toBeNull();
    expect(coverOf({})).toBeNull();
  });
  it("PostDraft từ chối ảnh bìa sai dạng", () => {
    const base = { platform: "facebook", connectionId: null, scheduledAt: null };
    expect(PostDraft.safeParse({ ...base, options: { cover: { path: PATH } } }).success).toBe(true);
    expect(PostDraft.safeParse({ ...base, options: { cover: { path: "x.jpg" } } }).success).toBe(false);
    expect(PostDraft.safeParse({ ...base, options: { cover: { timeMs: -1 } } }).success).toBe(false);
  });
  it("TikTok: khung hình người chọn, kẹp trong độ dài video, mặc định 1 giây", () => {
    expect(coverTimestamp({}, 30)).toBe(1000);
    expect(coverTimestamp({ cover: { timeMs: 4200 } }, 30)).toBe(4200);
    expect(coverTimestamp({ cover: { timeMs: 99_000 } }, 10)).toBe(9900);
    expect(coverTimestamp({ cover: { path: PATH } }, 10)).toBe(1000);
  });
});

describe("ảnh bìa: bộ đăng", () => {
  it("YouTube đặt ảnh bìa sau khi tải lên; 403 (kênh chưa xác minh) chỉ thành ghi chú", async () => {
    for (const [status, ok] of [[200, true], [403, false]] as const) {
      const { f, calls } = fake((url, init) => {
        if (url.includes("thumbnails/set")) return json({}, status);
        if (init?.method === "POST") return new Response(null, { status: 200, headers: { location: "https://upload/s" } });
        return json({ id: "abc", status: { privacyStatus: "public" } });
      });
      const r = await youtubePublisher.publish({ post: post({ options: { privacy: "public" } }), video, accessToken: "t", file, cover: jpeg, env, f });
      expect(r).toMatchObject({ state: "published", remoteId: "abc" });
      const thumb = calls.find((c) => c.url.includes("thumbnails/set?videoId=abc"));
      expect(thumb?.init?.headers).toMatchObject({ "content-type": "image/jpeg" });
      expect(r.state === "published" && r.notice).toEqual(ok ? null : expect.stringContaining("xác minh số điện thoại"));
    }
  });
  it("Facebook đặt ảnh bìa trước bước finish; lỗi không làm hỏng bài", async () => {
    for (const ok of [true, false]) {
      const { f, calls } = fake((url) => {
        if (url.endsWith("/thumbnails")) return ok ? json({ success: true }) : json({ error: { code: 100 } }, 400);
        if (url.includes("rupload")) return json({ success: true });
        if (calls.length === 1) return json({ video_id: "V1" });
        return json({ success: true });
      });
      const r = await facebookPublisher.publish({ post: post({ platform: "facebook" }), video, accessToken: "PT", accountId: "PAGE", file, cover: jpeg, env, f });
      expect(r).toMatchObject({ state: "processing", publishRef: "V1" });
      const i = calls.findIndex((c) => c.url === "https://graph.facebook.com/v25.0/V1/thumbnails");
      expect(i).toBe(2);
      expect(String(calls[3]!.init?.body)).toContain("upload_phase=finish");
      expect(r.state === "processing" && r.notice).toEqual(ok ? undefined : expect.stringContaining("ảnh bìa"));
    }
  });
  it("TikTok gửi đúng khung hình làm ảnh bìa", async () => {
    const { f, calls } = fake((url) => {
      if (url.includes("creator_info")) return json({ data: { privacy_level_options: ["SELF_ONLY"], max_video_post_duration_sec: 60 }, error: { code: "ok" } });
      if (url.includes("video/init")) return json({ data: { publish_id: "PID", upload_url: "https://up/x" }, error: { code: "ok" } });
      return new Response(null, { status: 201 });
    });
    const p = post({ platform: "tiktok", consent_at: "2026-12-07T00:00:00Z", options: { privacy_level: "SELF_ONLY", cover: { path: PATH, timeMs: 3300 } } });
    await tiktokPublisher.publish({ post: p, video, accessToken: "t", file, env, f });
    expect(JSON.parse(String(calls[1]!.init?.body)).post_info.video_cover_timestamp_ms).toBe(3300);
  });
  it("run-due đọc ảnh bìa theo đường dẫn trong options và truyền cho bộ đăng", async () => {
    const seen: (string | null)[] = [];
    const deps: RunDeps = {
      now: () => 0,
      claim: async () => [],
      video: async () => video,
      source: () => file,
      cover: async (path) => (seen.push(path), new Uint8Array([1])),
      connection: async (id) => ({ id, accountId: "acc" }),
      token: async () => "tok",
      save: async () => undefined,
      listProcessing: async () => [],
      listForStats: async () => [],
      env: {},
      publishers: {
        youtube: { platform: "youtube", publish: async ({ cover }) => ((await cover?.())?.length === 1 ? { state: "published", remoteId: "y" } : { state: "failed", retryable: false, message: "no cover" }) },
      } as RunDeps["publishers"],
    };
    expect(await publishOne(post({ options: { cover: { path: PATH } } }), deps)).toMatchObject({ state: "published" });
    expect(seen).toEqual([PATH]);
  });
});
