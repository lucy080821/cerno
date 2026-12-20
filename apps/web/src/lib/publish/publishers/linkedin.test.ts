import { describe, expect, it } from "vitest";
import { LI_DEFAULT_VERSION, linkedinPublisher, liFailure, littleText, liVersion, mediaState, postUrl } from "./linkedin";
import { facebookPublisher } from "./facebook";
import { photoTitle, tiktokPublisher } from "./tiktok";
import { youtubePublisher } from "./youtube";
import type { PostRow, VideoRow, VideoSource } from "./types";
import { parseLinkedinToken } from "@/lib/oauth/linkedin";
import { OAuthError } from "@/lib/oauth/types";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

function post(p: Partial<PostRow> = {}): PostRow {
  return {
    id: "p1", workspace_id: "w", video_id: "v", platform: "linkedin", connection_id: "c", title: "", caption: "Bài mới #ban_hang", hashtags: ["review"],
    options: { visibility: "PUBLIC" }, consent_at: null, scheduled_at: null, status: "publishing", publish_ref: null, remote_id: null, remote_url: null, attempts: 1, ...p,
  };
}
const image: VideoRow = { id: "v", title: "Ảnh", storage_path: "w/v.jpg", size_bytes: 10, mime: "image/jpeg", duration_sec: null, kind: "image" };
const video: VideoRow = { id: "v", title: "Video", storage_path: "w/v.mp4", size_bytes: 20, mime: "video/mp4", duration_sec: 30, kind: "video" };
const file = (size = 10, publicUrl?: string | null): VideoSource => ({
  size,
  mime: size === 10 ? "image/jpeg" : "video/mp4",
  signedUrl: async () => "https://signed.example/f",
  read: async (a, b) => new Uint8Array(b - a),
  ...(publicUrl !== undefined ? { publicUrl: async () => publicUrl } : {}),
});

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

describe("LinkedIn: hàm thuần", () => {
  it("littleText thoát ký tự đặc biệt và đổi hashtag sang mẫu của LinkedIn", () => {
    expect(littleText("Giá (giảm) 50% @shop", [])).toBe("Giá \\(giảm\\) 50% \\@shop");
    expect(littleText("Bài mới #ban_hang", ["review"])).toBe("Bài mới {hashtag|\\#|ban\\_hang}\n\n{hashtag|\\#|review}");
    expect(littleText("x".repeat(4000), [])).toHaveLength(3000);
  });
  it("phiên bản API: mặc định, đổi được bằng biến môi trường hợp lệ", () => {
    expect(liVersion({})).toBe(LI_DEFAULT_VERSION);
    expect(liVersion({ LINKEDIN_API_VERSION: "202701" })).toBe("202701");
    expect(liVersion({ LINKEDIN_API_VERSION: "bad" })).toBe(LI_DEFAULT_VERSION);
  });
  it("phân loại lỗi", () => {
    expect(liFailure(401, null)).toMatchObject({ auth: true, retryable: true });
    expect(liFailure(403, null)).toMatchObject({ retryable: false });
    expect(liFailure(426, null)).toMatchObject({ retryable: false });
    expect(liFailure(422, { message: "Content is a duplicate" })).toMatchObject({ retryable: false });
    expect(liFailure(429, null)).toMatchObject({ retryable: true });
    expect(liFailure(503, null)).toMatchObject({ retryable: true });
  });
  it("trạng thái media", () => {
    expect(mediaState("AVAILABLE")).toBe("ready");
    expect(mediaState("PROCESSING")).toBe("waiting");
    expect(mediaState("PROCESSING_FAILED")).toBe("failed");
  });
  it("token: hết hạn khi làm mới = thu hồi; lỗi khi đổi mã thì không", () => {
    const t = parseLinkedinToken({ access_token: "a", expires_in: 5_184_000, scope: "openid,w_member_social" }, true, 0, false);
    expect(t).toMatchObject({ accessToken: "a", expiresAt: 5_184_000_000, scopes: ["openid", "w_member_social"] });
    expect(() => parseLinkedinToken({}, false, 0, true)).toThrow(OAuthError);
    try {
      parseLinkedinToken({}, false, 0, true);
    } catch (e) {
      expect((e as OAuthError).code).toBe("revoked");
    }
    try {
      parseLinkedinToken({ error: "invalid_request" }, false, 0, false);
    } catch (e) {
      expect((e as OAuthError).code).toBe("failed");
    }
  });
});

describe("LinkedIn: đăng", () => {
  it("ảnh: tải lên rồi tạo bài ngay khi ảnh sẵn sàng", async () => {
    const { f, calls } = fake((url, init) => {
      if (url.includes("images?action=initializeUpload")) return json({ value: { uploadUrl: "https://up.example/img", image: "urn:li:image:1" } });
      if (url === "https://up.example/img") return new Response(null, { status: 201 });
      if (url.includes("/images/")) return json({ status: "AVAILABLE" });
      if (url.endsWith("/posts") && init?.method === "POST") return new Response(null, { status: 201, headers: { "x-restli-id": "urn:li:share:9" } });
      return json({}, 404);
    });
    const r = await linkedinPublisher.publish({ post: post(), video: image, accessToken: "t", accountId: "abc", file: file(), env, f });
    expect(r).toMatchObject({ state: "published", remoteId: "urn:li:share:9", url: postUrl("urn:li:share:9"), publishRef: "p:urn:li:share:9" });
    const body = JSON.parse(String(calls.find((c) => c.url.endsWith("/posts"))!.init!.body));
    expect(body).toMatchObject({ author: "urn:li:person:abc", visibility: "PUBLIC", content: { media: { id: "urn:li:image:1" } }, lifecycleState: "PUBLISHED" });
    expect((calls[0]!.init!.headers as Record<string, string>)["LinkedIn-Version"]).toBe(LI_DEFAULT_VERSION);
  });
  it("ảnh chưa sẵn sàng → đang xử lý; lượt sau tạo bài", async () => {
    const step1 = fake((url) => {
      if (url.includes("initializeUpload")) return json({ value: { uploadUrl: "https://up.example/img", image: "urn:li:image:2" } });
      if (url.includes("/images/")) return json({ status: "PROCESSING" });
      return new Response(null, { status: 201 });
    });
    const r1 = await linkedinPublisher.publish({ post: post(), video: image, accessToken: "t", accountId: "abc", file: file(), env, f: step1.f });
    expect(r1).toEqual({ state: "processing", publishRef: "i:urn:li:image:2" });
    const step2 = fake((url) => (url.includes("/images/") ? json({ status: "AVAILABLE" }) : new Response(null, { status: 201, headers: { "x-restli-id": "urn:li:share:3" } })));
    const r2 = await linkedinPublisher.checkStatus!({ post: post({ publish_ref: "i:urn:li:image:2" }), accessToken: "t", accountId: "abc", env, f: step2.f });
    expect(r2).toMatchObject({ state: "published", remoteId: "urn:li:share:3" });
  });
  it("bài đã tạo (p:) không bao giờ tạo lại", async () => {
    const { f, calls } = fake(() => json({}));
    const r = await linkedinPublisher.checkStatus!({ post: post({ publish_ref: "p:urn:li:share:1" }), accessToken: "t", accountId: "abc", env, f });
    expect(r).toMatchObject({ state: "published", remoteId: "urn:li:share:1" });
    expect(calls).toHaveLength(0);
  });
  it("video: tải từng phần, finalize với ETag, trả đang xử lý", async () => {
    const { f, calls } = fake((url) => {
      if (url.includes("videos?action=initializeUpload"))
        return json({ value: { video: "urn:li:video:7", uploadToken: "tok", uploadInstructions: [{ uploadUrl: "https://up.example/1", firstByte: 0, lastByte: 9 }, { uploadUrl: "https://up.example/2", firstByte: 10, lastByte: 19 }] } });
      if (url.startsWith("https://up.example/")) return new Response(null, { status: 200, headers: { etag: url.endsWith("1") ? "e1" : "e2" } });
      if (url.includes("finalizeUpload")) return new Response(null, { status: 200 });
      return json({}, 404);
    });
    const r = await linkedinPublisher.publish({ post: post(), video, accessToken: "t", accountId: "abc", file: file(20), env, f });
    expect(r).toMatchObject({ state: "processing", publishRef: "v:urn:li:video:7" });
    const fin = JSON.parse(String(calls.find((c) => c.url.includes("finalizeUpload"))!.init!.body));
    expect(fin.finalizeUploadRequest).toEqual({ video: "urn:li:video:7", uploadToken: "tok", uploadedPartIds: ["e1", "e2"] });
  });
  it("video quá ngắn bị từ chối, không gọi LinkedIn", async () => {
    const { f, calls } = fake(() => json({}));
    const r = await linkedinPublisher.publish({ post: post(), video: { ...video, duration_sec: 1 }, accessToken: "t", accountId: "abc", file: file(20), env, f });
    expect(r).toMatchObject({ state: "failed", retryable: false });
    expect(calls).toHaveLength(0);
  });
  it("video xử lý xong → tạo bài có tiêu đề", async () => {
    const { f, calls } = fake((url) => (url.includes("/videos/") ? json({ status: "AVAILABLE" }) : new Response(null, { status: 201, headers: { "x-restli-id": "urn:li:ugcPost:5" } })));
    const r = await linkedinPublisher.checkStatus!({ post: post({ publish_ref: "v:urn:li:video:7", title: "Tiêu đề" }), accessToken: "t", accountId: "abc", env, f });
    expect(r).toMatchObject({ state: "published", remoteId: "urn:li:ugcPost:5" });
    expect(JSON.parse(String(calls[1]!.init!.body)).content.media).toEqual({ id: "urn:li:video:7", title: "Tiêu đề" });
  });
});

describe("Bài ảnh trên các nền tảng khác", () => {
  it("YouTube từ chối ảnh", async () => {
    const { f } = fake(() => json({}));
    expect(await youtubePublisher.publish({ post: post({ platform: "youtube", title: "x" }), video: image, accessToken: "t", file: file(), env, f })).toMatchObject({ state: "failed", retryable: false });
  });
  it("Facebook đăng ảnh qua /photos", async () => {
    const { f, calls } = fake((url) => (url.includes("/photos") ? json({ id: "ph1", post_id: "page_123" }) : json({}, 404)));
    const r = await facebookPublisher.publish({ post: post({ platform: "facebook", caption: "Xin chào" }), video: image, accessToken: "t", accountId: "page", file: file(), env, f });
    expect(r.state).toBe("published");
    expect(calls[0]!.url).toContain("/page/photos");
  });
  it("Facebook lỗi bài ảnh nói về ảnh", async () => {
    const { f } = fake(() => json({ error: { code: 100, message: "bad" } }, 400));
    const r = await facebookPublisher.publish({ post: post({ platform: "facebook" }), video: image, accessToken: "t", accountId: "page", file: file(), env, f });
    expect(r).toMatchObject({ state: "failed", message: expect.stringContaining("Facebook từ chối ảnh: bad Nguyên nhân: Facebook báo dữ liệu") });
  });
  it("TikTok: tiêu đề ảnh lấy dòng đầu caption, bỏ hashtag, tối đa 90 ký tự", () => {
    expect(photoTitle("", "\nDòng đầu #tag\nDòng hai")).toBe("Dòng đầu");
    expect(photoTitle("Tự đặt", "x")).toBe("Tự đặt");
    expect([...photoTitle("ạ".repeat(200), "")]).toHaveLength(90);
  });
  it("TikTok: bài ảnh dùng PULL_FROM_URL với link proxy", async () => {
    const { f, calls } = fake((url) => {
      if (url.includes("creator_info")) return json({ data: { privacy_level_options: ["SELF_ONLY"], creator_username: "shop" }, error: { code: "ok" } });
      if (url.includes("content/init")) return json({ data: { publish_id: "pp1" }, error: { code: "ok" } });
      return json({}, 404);
    });
    const tt = post({ platform: "tiktok", consent_at: "2026-12-07T00:00:00Z", options: { privacy_level: "SELF_ONLY" } });
    const r = await tiktokPublisher.publish({ post: tt, video: image, accessToken: "t", file: file(10, "https://cerno.cloud/api/publish/media/abc.def"), env, f });
    expect(r).toMatchObject({ state: "processing", publishRef: "pp1" });
    const body = JSON.parse(String(calls[1]!.init!.body));
    expect(body).toMatchObject({ media_type: "PHOTO", post_mode: "DIRECT_POST", source_info: { source: "PULL_FROM_URL", photo_images: ["https://cerno.cloud/api/publish/media/abc.def"] } });
  });
  it("TikTok: thiếu địa chỉ https công khai → lỗi không thử lại", async () => {
    const { f } = fake((url) => (url.includes("creator_info") ? json({ data: { privacy_level_options: ["SELF_ONLY"] }, error: { code: "ok" } }) : json({}, 404)));
    const tt = post({ platform: "tiktok", consent_at: "2026-12-07T00:00:00Z", options: { privacy_level: "SELF_ONLY" } });
    expect(await tiktokPublisher.publish({ post: tt, video: image, accessToken: "t", file: file(10, null), env, f })).toMatchObject({ state: "failed", retryable: false });
  });
});
