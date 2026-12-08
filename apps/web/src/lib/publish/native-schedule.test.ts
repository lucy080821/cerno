import { describe, expect, it } from "vitest";
import { facebookPublisher, reelState } from "./publishers/facebook";
import type { PostRow, Publisher, PublishResult, VideoRow, VideoSource } from "./publishers/types";
import { youtubePublisher, ytMetadata, ytScheduledState } from "./publishers/youtube";
import { nativePatch, publishOne, remoteAction, type PostPatch, type RunDeps } from "./run-due";
import { isPlatformScheduled, nativeScheduleAt, postStatusLabel, type Platform } from "./types";

/** Hẹn giờ có sẵn của YouTube/Facebook: tải lên ngay, nền tảng tự công khai đúng giờ. */
const NOW = Date.UTC(2026, 11, 8, 15);
const AT = Date.UTC(2026, 11, 9, 4, 30);
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
function post(p: Partial<PostRow> = {}): PostRow {
  return {
    id: "p", workspace_id: "w", video_id: "v", platform: "youtube", connection_id: "c", title: "Video hay", caption: "Mô tả", hashtags: [],
    options: { privacy: "public" }, consent_at: null, scheduled_at: new Date(AT).toISOString(), status: "publishing", publish_ref: null,
    remote_id: null, remote_url: null, attempts: 1, ...p,
  };
}
const video: VideoRow = { id: "v", title: "Video", storage_path: "w/v.mp4", size_bytes: 20, mime: "video/mp4", duration_sec: 30 };
const file: VideoSource = { size: 20, mime: "video/mp4", signedUrl: async () => "https://signed.example/v.mp4", read: async (a, b) => new Uint8Array(b - a) };
function fake(handler: (url: string, init: RequestInit | undefined) => Response) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return handler(url, init);
  }) as unknown as typeof fetch;
  return { f, calls };
}

describe("nativeScheduleAt", () => {
  const iso = (ms: number) => new Date(ms).toISOString();
  it("YouTube công khai + đủ xa giờ đăng thì hẹn trên nền tảng", () => {
    expect(nativeScheduleAt("youtube", { privacy: "public" }, iso(AT), NOW)).toBe(AT);
    expect(nativeScheduleAt("youtube", {}, iso(AT), NOW)).toBe(AT);
  });
  it("YouTube không công khai, giờ quá gần, TikTok thì để Cerno tự đăng", () => {
    expect(nativeScheduleAt("youtube", { privacy: "unlisted" }, iso(AT), NOW)).toBeNull();
    expect(nativeScheduleAt("youtube", { privacy: "public" }, iso(NOW + 5 * 60_000), NOW)).toBeNull();
    expect(nativeScheduleAt("tiktok", {}, iso(AT), NOW)).toBeNull();
    expect(nativeScheduleAt("facebook", {}, iso(NOW + 40 * 86400_000), NOW)).toBeNull();
    expect(nativeScheduleAt("facebook", {}, null, NOW)).toBeNull();
  });
  it("nhãn phân biệt bài đã hẹn trên nền tảng", () => {
    expect(isPlatformScheduled({ status: "scheduled", remoteUrl: "u" })).toBe(true);
    expect(isPlatformScheduled({ status: "scheduled", remoteUrl: null })).toBe(false);
    expect(postStatusLabel({ status: "scheduled", remoteUrl: "u", platform: "facebook" })).toBe("Đã hẹn trên Facebook");
    expect(postStatusLabel({ status: "scheduled", remoteUrl: null, platform: "facebook" })).toBe("Đã hẹn giờ");
  });
});

describe("YouTube hẹn giờ", () => {
  it("metadata: riêng tư + publishAt", () => {
    expect(ytMetadata(post(), AT).status).toEqual({ privacyStatus: "private", publishAt: new Date(AT).toISOString(), selfDeclaredMadeForKids: false });
  });
  it("tải lên xong trả scheduled (không báo ép riêng tư)", async () => {
    const { f, calls } = fake((url, init) =>
      init?.method === "POST" ? new Response(null, { status: 200, headers: { location: "https://upload.example/s" } }) : json({ id: "abc", status: { privacyStatus: "private", publishAt: new Date(AT).toISOString() } }),
    );
    const r = await youtubePublisher.publish({ post: post(), video, accessToken: "t", file, env: {}, scheduleAt: AT, f });
    expect(r).toEqual({ state: "scheduled", remoteId: "abc", url: "https://www.youtube.com/shorts/abc", publishRef: "abc", notice: null });
    expect(JSON.parse(String(calls[0]!.init!.body)).status.publishAt).toBe(new Date(AT).toISOString());
  });
  it("YouTube bỏ giờ hẹn (app chưa xác minh) thì vẫn giữ video, kèm ghi chú", async () => {
    const { f } = fake((_u, init) =>
      init?.method === "POST" ? new Response(null, { status: 200, headers: { location: "https://upload.example/s" } }) : json({ id: "abc", status: { privacyStatus: "private" } }),
    );
    const r = await youtubePublisher.publish({ post: post(), video, accessToken: "t", file, env: {}, scheduleAt: AT, f });
    expect(r.state).toBe("scheduled");
    expect(r.state === "scheduled" && r.notice).toMatch(/YouTube Studio/);
  });
  it("trạng thái sau giờ hẹn: công khai → đã đăng; còn chờ → xử lý; mất video → lỗi", () => {
    expect(ytScheduledState("abc", { status: { privacyStatus: "public" } }, AT)).toMatchObject({ state: "published", url: "https://www.youtube.com/shorts/abc" });
    expect(ytScheduledState("abc", { status: { privacyStatus: "private", publishAt: new Date(AT).toISOString() } }, AT + 60_000)).toMatchObject({ state: "processing" });
    expect(ytScheduledState("abc", null, AT)).toMatchObject({ state: "failed", retryable: false });
    expect(ytScheduledState("abc", { status: { privacyStatus: "private" } }, AT).state).toBe("published");
  });
  it("đổi giờ và xoá; thiếu quyền thì trả câu nhắc", async () => {
    const ok = fake(() => new Response(null, { status: 204 }));
    expect(await youtubePublisher.reschedule!({ ref: "abc", at: AT, post: post(), accessToken: "t", env: {}, f: ok.f })).toBeNull();
    expect(JSON.parse(String(ok.calls[0]!.init!.body))).toMatchObject({ id: "abc", status: { privacyStatus: "private", publishAt: new Date(AT).toISOString() } });
    expect(await youtubePublisher.remove!({ ref: "abc", accessToken: "t", env: {}, f: ok.f })).toBeNull();
    expect(ok.calls[1]!.init!.method).toBe("DELETE");
    const denied = fake(() => json({ error: { code: 403 } }, 403));
    expect(await youtubePublisher.remove!({ ref: "abc", accessToken: "t", env: {}, f: denied.f })).toMatch(/YouTube Studio/);
    expect(await youtubePublisher.remove!({ ref: "abc", accessToken: "t", env: {}, f: fake(() => json({}, 404)).f })).toBeNull();
  });
});

describe("Facebook hẹn giờ", () => {
  it("bước finish gửi SCHEDULED + scheduled_publish_time rồi trả scheduled", async () => {
    const { f, calls } = fake((url) => (url.includes("rupload") ? json({ success: true }) : url.includes("video_reels") ? json({ video_id: "fb1", success: true }) : json({})));
    const r = await facebookPublisher.publish({ post: post({ platform: "facebook" }), video, accessToken: "t", accountId: "page", file, env: {}, scheduleAt: AT, f });
    expect(r).toMatchObject({ state: "scheduled", remoteId: "fb1", publishRef: "fb1" });
    const finish = new URLSearchParams(String(calls.at(-1)!.init!.body));
    expect(finish.get("video_state")).toBe("SCHEDULED");
    expect(finish.get("scheduled_publish_time")).toBe(String(AT / 1000));
  });
  it("Reel đang chờ giờ hẹn là đang xử lý, không xuất bản lại", async () => {
    expect(reelState("fb1", { status: { publishing_phase: { publish_status: "scheduled" } } })).toMatchObject({ state: "processing" });
    const { f, calls } = fake(() => json({ status: { uploading_phase: { status: "complete" }, publishing_phase: { status: "not_started", publish_status: "scheduled" } } }));
    const r = await facebookPublisher.checkStatus!({ post: post({ platform: "facebook", publish_ref: "fb1" }), accessToken: "t", accountId: "page", env: {}, f });
    expect(r.state).toBe("processing");
    expect(calls).toHaveLength(1);
  });
});

describe("publishOne với scheduleAt", () => {
  function deps(publisher: Partial<Publisher>) {
    const saved: PostPatch[] = [];
    const d: RunDeps = {
      now: () => NOW,
      claim: async () => [],
      video: async () => video,
      source: () => file,
      connection: async (id) => ({ id, accountId: "acc" }),
      token: async () => "tok",
      save: async (_id, p) => void saved.push(p),
      listProcessing: async () => [],
      listForStats: async () => [],
      publishers: { youtube: { platform: "youtube", publish: async () => ({ state: "failed", retryable: true, message: "x" }), ...publisher } } as Record<Platform, Publisher>,
      env: {},
    };
    return { d, saved };
  }
  it("hẹn được: bài vẫn scheduled, có publish_ref + link, đặt lại số lần thử", async () => {
    let got: number | null | undefined;
    const { d, saved } = deps({ publish: async (a) => ((got = a.scheduleAt), { state: "scheduled", remoteId: "abc", url: "u", publishRef: "abc" }) });
    await publishOne(post(), d, { scheduleAt: AT });
    expect(got).toBe(AT);
    expect(saved[0]).toMatchObject({ status: "scheduled", publish_ref: "abc", remote_url: "u", attempts: 0, lease_until: null });
  });
  it("không hẹn được: KHÔNG thành lỗi, quay về scheduled để Cerno tự đăng", async () => {
    const { d, saved } = deps({ publish: async () => ({ state: "failed", retryable: false, message: "YouTube từ chối." }) });
    await publishOne(post(), d, { scheduleAt: AT });
    expect(saved[0]).toMatchObject({ status: "scheduled", publish_ref: null, remote_url: null, attempts: 0 });
    expect(saved[0]!.notice).toMatch(/Cerno sẽ tự đăng/);
  });
  it("nativePatch giữ nguyên hành vi với kết quả khác", () => {
    const r: PublishResult = { state: "published", remoteId: "r" };
    expect(nativePatch(r, "youtube", 1, NOW).status).toBe("published");
  });
  it("remoteAction: không có gì trên nền tảng thì bỏ qua; có thì gọi nền tảng", async () => {
    const calls: string[] = [];
    const { d } = deps({ remove: async ({ ref }) => (calls.push(ref), null) });
    expect(await remoteAction(post(), d, { kind: "remove" })).toBeNull();
    expect(calls).toEqual([]);
    expect(await remoteAction(post({ publish_ref: "abc" }), d, { kind: "remove" })).toBeNull();
    expect(calls).toEqual(["abc"]);
    const { d: d2 } = deps({ remove: async () => null });
    d2.token = async () => Promise.reject(Object.assign(new Error("x"), { code: "revoked" }));
    expect(await remoteAction(post({ publish_ref: "abc" }), d2, { kind: "remove" })).toMatch(/thu hồi/);
  });
});

describe("ảnh bìa YouTube đặt SAU khi YouTube xử lý xong", () => {
  it("chờ processingDetails rồi mới gọi thumbnails.set", async () => {
    const { YT_PROCESS_WAIT } = await import("./publishers/youtube");
    YT_PROCESS_WAIT.delayMs = 1;
    let polls = 0;
    const order: string[] = [];
    const { f } = fake((url, init) => {
      if (url.includes("uploadType=resumable")) return new Response(null, { status: 200, headers: { location: "https://upload.example/s" } });
      if (url.includes("processingDetails")) {
        order.push("poll");
        return json({ items: [{ processingDetails: { processingStatus: ++polls < 3 ? "processing" : "succeeded" } }] });
      }
      if (url.includes("thumbnails/set")) return order.push("thumb"), json({});
      if (init?.method === "PUT") return json({ id: "abc", status: { privacyStatus: "private", publishAt: new Date(AT).toISOString() } });
      return json({});
    });
    const r = await youtubePublisher.publish({ post: post(), video, accessToken: "t", file, env: {}, scheduleAt: AT, cover: async () => new Uint8Array(3), f });
    expect(r).toMatchObject({ state: "scheduled", notice: null });
    expect(order).toEqual(["poll", "poll", "poll", "thumb"]);
  });
});
