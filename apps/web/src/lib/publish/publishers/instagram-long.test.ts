import { describe, expect, it } from "vitest";
import { igTokenError, igTokenSet, instagram, REFRESH_EVERY_MS } from "@/lib/oauth/instagram";
import { platformLabel, postFormat, readinessErrors, videoFormat } from "../types";
import { facebookPublisher, fbRef, longVideoState } from "./facebook";
import { igFailure, igRef, instagramPublisher } from "./instagram";
import type { PostRow, VideoRow, VideoSource } from "./types";
import { youtubePublisher } from "./youtube";
import { publishOne, type RunDeps } from "../run-due";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

function post(p: Partial<PostRow> = {}): PostRow {
  return {
    id: "p1", workspace_id: "w", video_id: "v", platform: "instagram", connection_id: "c", title: "", caption: "Mô tả", hashtags: ["review"],
    options: {}, consent_at: null, scheduled_at: null, status: "publishing", publish_ref: null, remote_id: null, remote_url: null, attempts: 1, ...p,
  };
}
const short: VideoRow = { id: "v", title: "Video", storage_path: "w/v.mp4", size_bytes: 20, mime: "video/mp4", duration_sec: 30, width: 1080, height: 1920 };
const long: VideoRow = { ...short, duration_sec: 600, width: 1920, height: 1080 };
const file = (): VideoSource => ({ size: 20, mime: "video/mp4", signedUrl: async () => "https://signed.example/v.mp4", read: async (a, b) => new Uint8Array(b - a) });
type Call = { url: string; init?: RequestInit };
function fake(handler: (url: string, init: RequestInit | undefined, n: number) => Response) {
  const calls: Call[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return handler(url, init, calls.length);
  }) as unknown as typeof fetch;
  return { f, calls };
}
const env = { META_GRAPH_VERSION: "v25.0" };
const body = (c: Call) => new URLSearchParams(String(c.init?.body ?? ""));

describe("video ngắn hay dài", () => {
  it("dọc ≤ 3 phút là ngắn; dài hơn hoặc khung ngang là dài; chưa rõ là ngắn", () => {
    expect(videoFormat({ durationSec: 30, width: 1080, height: 1920 })).toBe("short");
    expect(videoFormat({ durationSec: 600, width: 1080, height: 1920 })).toBe("long");
    expect(videoFormat({ durationSec: 30, width: 1920, height: 1080 })).toBe("long");
    expect(videoFormat({ durationSec: null, width: null, height: null })).toBe("short");
  });
  it("Facebook: video dọc 2 phút là video thường (Reels chỉ ≤ 90 giây); Instagram luôn là Reels", () => {
    const v = { durationSec: 120, width: 1080, height: 1920 };
    expect(postFormat("youtube", v)).toBe("short");
    expect(postFormat("facebook", v)).toBe("long");
    expect(postFormat("instagram", { durationSec: 600, width: 1920, height: 1080 })).toBe("short");
  });
  it("nhãn nền tảng theo dạng thật sẽ đăng", () => {
    expect(platformLabel("youtube", "video", { durationSec: 30, width: 1080, height: 1920 })).toBe("YouTube Shorts");
    expect(platformLabel("youtube", "video", { durationSec: 900, width: 1920, height: 1080 })).toBe("Video YouTube");
    expect(platformLabel("facebook", "video", { durationSec: 900, width: 1920, height: 1080 })).toBe("Video Facebook");
    expect(platformLabel("instagram", "video", { durationSec: 30, width: 1080, height: 1920 })).toBe("Instagram Reels");
    expect(platformLabel("facebook", "image")).toBe("Facebook");
    expect(platformLabel("youtube")).toBe("YouTube");
  });
  it("Instagram nhận cả video và ảnh, chỉ cần chọn tài khoản", () => {
    expect(readinessErrors({ platform: "instagram", connectionId: "c", title: "", options: {}, consent: false }, "image")).toEqual([]);
    expect(readinessErrors({ platform: "instagram", connectionId: null, title: "", options: {}, consent: false })).toHaveLength(1);
  });
});

describe("YouTube video dài", () => {
  it("link xem là /watch thay vì /shorts", async () => {
    const { f } = fake((url, init) =>
      init?.method === "POST" ? new Response(null, { status: 200, headers: { location: "https://upload.example/s" } }) : json({ id: "abc", status: { privacyStatus: "public" } }),
    );
    const r = await youtubePublisher.publish({ post: post({ platform: "youtube", title: "T", options: { privacy: "public" } }), video: long, accessToken: "t", file: file(), env, f });
    expect(r).toMatchObject({ state: "published", url: "https://www.youtube.com/watch?v=abc" });
  });
});

describe("Facebook video dài", () => {
  it("đăng qua /{page}/videos với file_url, mã phiên v:<id>, không gọi Reels", async () => {
    const { f, calls } = fake(() => json({ id: "777" }));
    const r = await facebookPublisher.publish({ post: post({ platform: "facebook", caption: "Xin chào" }), video: long, accessToken: "pt", accountId: "page1", file: file(), env, f });
    expect(r).toEqual({ state: "processing", publishRef: "v:777" });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://graph.facebook.com/v25.0/page1/videos");
    const b = body(calls[0]!);
    expect(b.get("file_url")).toBe("https://signed.example/v.mp4");
    expect(b.get("published")).toBe("true");
    expect(b.get("description")).toBe("Xin chào\n\n#review");
  });
  it("hẹn giờ: published=false + scheduled_publish_time, trả scheduled", async () => {
    const at = Date.UTC(2026, 11, 20, 3);
    const { f, calls } = fake(() => json({ id: "778" }));
    const r = await facebookPublisher.publish({ post: post({ platform: "facebook" }), video: long, accessToken: "pt", accountId: "page1", file: file(), env, scheduleAt: at, f });
    expect(r).toMatchObject({ state: "scheduled", remoteId: "778", publishRef: "v:778" });
    expect(body(calls[0]!).get("published")).toBe("false");
    expect(body(calls[0]!).get("scheduled_publish_time")).toBe(String(at / 1000));
  });
  it("video ngắn vẫn đi đường Reels", async () => {
    const { f, calls } = fake(() => json({ video_id: "r1", success: true }));
    await facebookPublisher.publish({ post: post({ platform: "facebook" }), video: short, accessToken: "pt", accountId: "page1", file: file(), env, f });
    expect(calls[0]!.url).toContain("/page1/video_reels");
  });
  it("trạng thái video dài + mã phiên", async () => {
    expect(fbRef("v:9")).toEqual({ id: "9", long: true });
    expect(fbRef("9")).toEqual({ id: "9", long: false });
    expect(longVideoState("9", { status: { video_status: "processing" } })).toEqual({ state: "processing", publishRef: "v:9" });
    expect(longVideoState("9", { status: { video_status: "ready" }, permalink_url: "/page/videos/9" })).toMatchObject({ state: "published", remoteId: "9", url: "https://www.facebook.com/page/videos/9" });
    expect(longVideoState("9", { status: { video_status: "ready", publishing_phase: { publish_status: "scheduled" } } })).toMatchObject({ state: "processing" });
    expect(longVideoState("9", { status: { video_status: "error" } })).toMatchObject({ state: "failed", retryable: false });
    const { f, calls } = fake(() => json({ status: { video_status: "ready" } }));
    const r = await facebookPublisher.checkStatus!({ post: post({ platform: "facebook", publish_ref: "v:9" }), accessToken: "pt", accountId: "page1", env, f });
    expect(r).toMatchObject({ state: "published", remoteId: "9" });
    expect(calls[0]!.url).toContain("/v25.0/9?fields=status");
  });
});

describe("Instagram OAuth", () => {
  it("token dài hạn: refresh token = chính token, hạn access tối đa 7 ngày", () => {
    const t = igTokenSet({ access_token: "L", expires_in: 5184000 }, 1000, ["instagram_business_content_publish"]);
    expect(t).toEqual({ accessToken: "L", refreshToken: "L", expiresAt: 1000 + REFRESH_EVERY_MS, scopes: ["instagram_business_content_publish"] });
  });
  it("lỗi lúc làm mới = thu hồi; lỗi khi đổi mã không phải thu hồi", () => {
    expect(igTokenError({ error: { code: 190, message: "x" } }, 400, true).code).toBe("revoked");
    expect(igTokenError({ error_type: "OAuthException", error_message: "bad code" }, 400, false).code).toBe("failed");
  });
  it("đổi mã → token ngắn → token dài hạn; đọc user_id + username", async () => {
    const { f, calls } = fake((url) => {
      if (url.startsWith("https://api.instagram.com/oauth/access_token")) return json({ access_token: "S", user_id: 123, permissions: ["instagram_business_basic", "instagram_business_content_publish"] });
      if (url.includes("ig_exchange_token")) return json({ access_token: "L", token_type: "bearer", expires_in: 5184000 });
      return json({ user_id: "17841400000000001", username: "cerno.test" });
    });
    const t = await instagram.exchange({ code: "abc#_", redirectUri: "https://cerno.cloud/api/oauth/instagram/callback", env: { INSTAGRAM_APP_ID: "1", INSTAGRAM_APP_SECRET: "s" }, f });
    expect(t.accessToken).toBe("L");
    expect(t.scopes).toContain("instagram_business_content_publish");
    expect(body(calls[0]!).get("code")).toBe("abc");
    const me = await instagram.identify!({ accessToken: "L", f });
    expect(me).toEqual({ accountId: "17841400000000001", accountName: "@cerno.test" });
  });
  it("link cấp quyền xin đúng quyền đăng bài", () => {
    const u = new URL(instagram.authorizeUrl({ redirectUri: "https://x/cb", state: "st", env: { INSTAGRAM_APP_ID: "42" } }));
    expect(u.origin + u.pathname).toBe("https://www.instagram.com/oauth/authorize");
    expect(u.searchParams.get("scope")).toBe("instagram_business_basic,instagram_business_content_publish");
    expect(u.searchParams.get("client_id")).toBe("42");
  });
});

describe("Instagram đăng bài", () => {
  it("video: tạo container REELS rồi chờ xử lý", async () => {
    const { f, calls } = fake(() => json({ id: "C1" }));
    const r = await instagramPublisher.publish({ post: post({ options: { cover: { timeMs: 2500 } } }), video: short, accessToken: "t", accountId: "IG1", file: file(), env, f });
    expect(r).toEqual({ state: "processing", publishRef: "c:C1" });
    expect(calls[0]!.url).toBe("https://graph.instagram.com/v25.0/IG1/media");
    const b = body(calls[0]!);
    expect(b.get("media_type")).toBe("REELS");
    expect(b.get("video_url")).toBe("https://signed.example/v.mp4");
    expect(b.get("thumb_offset")).toBe("2500");
    expect(b.get("caption")).toBe("Mô tả\n\n#review");
  });
  it("ảnh: container xong ngay thì xuất bản luôn và lấy permalink", async () => {
    const { f, calls } = fake((url) => {
      if (url.endsWith("/IG1/media")) return json({ id: "C2" });
      if (url.includes("/C2?fields=status_code")) return json({ status_code: "FINISHED" });
      if (url.endsWith("/media_publish")) return json({ id: "M2" });
      return json({ permalink: "https://www.instagram.com/p/xyz/" });
    });
    const r = await instagramPublisher.publish({ post: post(), video: { ...short, kind: "image" }, accessToken: "t", accountId: "IG1", file: file(), env, f });
    expect(r).toEqual({ state: "published", remoteId: "M2", url: "https://www.instagram.com/p/xyz/", publishRef: "m:M2" });
    expect(body(calls[0]!).get("image_url")).toBe("https://signed.example/v.mp4");
    expect(body(calls[2]!).get("creation_id")).toBe("C2");
  });
  it("video quá 15 phút bị từ chối trước khi gọi Instagram", async () => {
    const { f, calls } = fake(() => json({}));
    const r = await instagramPublisher.publish({ post: post(), video: { ...long, duration_sec: 1200 }, accessToken: "t", accountId: "IG1", file: file(), env, f });
    expect(r).toMatchObject({ state: "failed", retryable: false });
    expect(calls).toHaveLength(0);
  });
  it("hỏi trạng thái: đang xử lý / lỗi / hết hạn thì tải lại", async () => {
    const st = (code: string) => fake(() => json({ status_code: code })).f;
    expect(await instagramPublisher.checkStatus!({ post: post({ publish_ref: "c:C1" }), accessToken: "t", accountId: "IG1", env, f: st("IN_PROGRESS") })).toEqual({ state: "processing", publishRef: "c:C1" });
    expect(await instagramPublisher.checkStatus!({ post: post({ publish_ref: "c:C1" }), accessToken: "t", accountId: "IG1", env, f: st("ERROR") })).toMatchObject({ state: "failed", retryable: false });
    expect(await instagramPublisher.checkStatus!({ post: post({ publish_ref: "c:C1" }), accessToken: "t", accountId: "IG1", env, f: st("EXPIRED") })).toMatchObject({ state: "failed", retryable: true, restart: true });
    expect(igRef("m:5")).toEqual({ kind: "media", id: "5" });
    expect(igRef("x")).toBeNull();
  });
  it("phân loại lỗi", () => {
    expect(igFailure(400, { error: { code: 190 } })).toMatchObject({ auth: true });
    expect(igFailure(400, { error: { code: 9, error_subcode: 2207042 } })).toMatchObject({ retryable: true });
    expect(igFailure(400, { error: { code: 10 } })).toMatchObject({ retryable: false });
    expect(igFailure(500, null)).toMatchObject({ retryable: true });
  });
  it("container hết hạn: run-due xoá publish_ref để lần sau tải lên lại", async () => {
    const saved: Record<string, unknown>[] = [];
    const deps = {
      now: () => 1_000_000,
      env,
      publishers: { instagram: instagramPublisher },
      connection: async () => ({ id: "c", accountId: "IG1" }),
      token: async () => "t",
      save: async (_id: string, patch: Record<string, unknown>) => void saved.push(patch),
    } as unknown as RunDeps;
    const prev = globalThis.fetch;
    globalThis.fetch = (async () => json({ status_code: "EXPIRED" })) as unknown as typeof fetch;
    try {
      await publishOne(post({ publish_ref: "c:C1" }), deps);
    } finally {
      globalThis.fetch = prev;
    }
    expect(saved[0]).toMatchObject({ status: "failed", publish_ref: null });
    expect(saved[0]!.next_attempt_at).toBeTruthy();
  });
});
