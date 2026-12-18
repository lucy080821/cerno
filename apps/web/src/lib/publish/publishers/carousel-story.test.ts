import { describe, expect, it } from "vitest";
import { carouselOf, isStory, readinessErrors, PostDraft } from "../types";
import { facebookPublisher } from "./facebook";
import { instagramPublisher } from "./instagram";
import { linkedinPublisher } from "./linkedin";
import type { PostRow, VideoRow, VideoSource } from "./types";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const post = (platform: PostRow["platform"], options: Record<string, unknown> = {}): PostRow => ({
  id: "p", workspace_id: "w", video_id: "v", platform, connection_id: "c", title: "", caption: "Chữ", hashtags: [], options,
  consent_at: null, scheduled_at: null, status: "publishing", publish_ref: null, remote_id: null, remote_url: null, attempts: 1,
});
const img: VideoRow = { id: "v", kind: "image", title: "a", storage_path: "w/a.jpg", size_bytes: 4, mime: "image/jpeg", duration_sec: null };
const vid: VideoRow = { id: "v", kind: "video", title: "a", storage_path: "w/a.mp4", size_bytes: 4, mime: "video/mp4", duration_sec: 20, width: 1080, height: 1920 };
const src = (n: string): VideoSource => ({ size: 4, mime: "image/jpeg", signedUrl: async () => `https://s.example/${n}.jpg`, read: async () => new Uint8Array(4) });
const IDS = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];

function fake(handler: (url: string, body: URLSearchParams) => Response) {
  const calls: { url: string; body: URLSearchParams }[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    const body = new URLSearchParams(typeof init?.body === "string" || init?.body instanceof URLSearchParams ? String(init.body) : "");
    calls.push({ url, body });
    return handler(url, body);
  }) as unknown as typeof fetch;
  return { f, calls };
}
const env = { META_GRAPH_VERSION: "v25.0" };

describe("tuỳ chọn carousel và Story", () => {
  it("đọc carousel hợp lệ, bỏ qua rác", () => {
    expect(carouselOf({ carousel: IDS })).toEqual(IDS);
    expect(carouselOf({ carousel: ["x"] })).toEqual([]);
    expect(isStory({ story: true })).toBe(true);
    expect(isStory({ story: "yes" })).toBe(false);
  });
  it("PostDraft từ chối carousel trùng và Story không phải boolean", () => {
    const base = { platform: "facebook", connectionId: null, scheduledAt: null };
    expect(PostDraft.safeParse({ ...base, options: { carousel: [IDS[0], IDS[0]] } }).success).toBe(false);
    expect(PostDraft.safeParse({ ...base, options: { story: "x" } }).success).toBe(false);
    expect(PostDraft.safeParse({ ...base, options: { carousel: IDS } }).success).toBe(true);
  });
  it("Story chỉ Facebook/Instagram, không đi cùng carousel; carousel chỉ cho ảnh", () => {
    const d = (platform: "facebook" | "tiktok", options: Record<string, unknown>) => ({ platform, connectionId: "c", title: "", options, consent: true });
    expect(readinessErrors(d("tiktok", { story: true, privacy_level: "SELF_ONLY" }), "image")).toHaveLength(1);
    expect(readinessErrors(d("facebook", { story: true, carousel: IDS }), "image")).toHaveLength(1);
    expect(readinessErrors(d("facebook", { carousel: IDS }), "video")).toHaveLength(1);
    expect(readinessErrors(d("facebook", { story: true }), "video")).toEqual([]);
    expect(readinessErrors(d("facebook", { carousel: IDS }), "image")).toEqual([]);
  });
});

describe("Instagram", () => {
  it("carousel: container con cho từng ảnh rồi container cha CAROUSEL có caption", async () => {
    let n = 0;
    const { f, calls } = fake((url) => (url.endsWith("/media") ? json({ id: `c${++n}` }) : json({ status_code: "FINISHED", id: "m1", permalink: "https://instagram.com/p/x" })));
    const r = await instagramPublisher.publish({ post: post("instagram"), video: img, file: src("a"), extra: [src("b"), src("c")], accessToken: "t", accountId: "ig", env, f });
    const media = calls.filter((c) => c.url.endsWith("/ig/media"));
    expect(media).toHaveLength(4);
    expect(media.slice(0, 3).map((c) => c.body.get("is_carousel_item"))).toEqual(["true", "true", "true"]);
    expect(media[3]!.body.get("media_type")).toBe("CAROUSEL");
    expect(media[3]!.body.get("children")).toBe("c1,c2,c3");
    expect(media[3]!.body.get("caption")).toContain("Chữ");
    expect(r.state).toBe("published");
  });
  it("Story ảnh: STORIES, không caption; Story video: STORIES + video_url, đang xử lý", async () => {
    const { f, calls } = fake((url) => (url.endsWith("/media") ? json({ id: "c1" }) : json({ status_code: "FINISHED", id: "m1" })));
    await instagramPublisher.publish({ post: post("instagram", { story: true }), video: img, file: src("a"), accessToken: "t", accountId: "ig", env, f });
    const b = calls[0]!.body;
    expect([b.get("media_type"), b.get("image_url"), b.get("caption")]).toEqual(["STORIES", "https://s.example/a.jpg", null]);
    const v = fake(() => json({ id: "c9" }));
    const r = await instagramPublisher.publish({ post: post("instagram", { story: true }), video: vid, file: { ...src("v"), mime: "video/mp4" }, accessToken: "t", accountId: "ig", env, f: v.f });
    expect(v.calls[0]!.body.get("video_url")).toBe("https://s.example/v.jpg");
    expect(v.calls[0]!.body.get("media_type")).toBe("STORIES");
    expect(r).toMatchObject({ state: "processing", publishRef: "c:c9" });
  });
});

describe("Facebook", () => {
  it("carousel: ảnh chưa đăng rồi một bài /feed với attached_media", async () => {
    let n = 0;
    const { f, calls } = fake((url) => (url.endsWith("/photos") ? json({ id: `ph${++n}` }) : json({ id: "page_post" })));
    const r = await facebookPublisher.publish({ post: post("facebook"), video: img, file: src("a"), extra: [src("b")], accessToken: "t", accountId: "pg", env, f });
    expect(calls.slice(0, 2).every((c) => c.body.get("published") === "false")).toBe(true);
    const feed = calls[2]!;
    expect(feed.url).toContain("/pg/feed");
    expect(feed.body.get("attached_media[0]")).toBe('{"media_fbid":"ph1"}');
    expect(feed.body.get("attached_media[1]")).toBe('{"media_fbid":"ph2"}');
    expect(r).toMatchObject({ state: "published", remoteId: "page_post" });
  });
  it("Story ảnh: ảnh chưa đăng → photo_stories", async () => {
    const { f, calls } = fake((url) => (url.endsWith("/photos") ? json({ id: "ph1" }) : json({ success: true, post_id: "st1" })));
    const r = await facebookPublisher.publish({ post: post("facebook", { story: true }), video: img, file: src("a"), accessToken: "t", accountId: "pg", env, f });
    expect(calls[1]!.url).toContain("/pg/photo_stories");
    expect(calls[1]!.body.get("photo_id")).toBe("ph1");
    expect(r).toMatchObject({ state: "published", remoteId: "st1" });
  });
  it("Story video dùng video_stories và chỉ chốt phiên (không mô tả)", async () => {
    const { f, calls } = fake((url) => (url.includes("rupload") ? json({ success: true }) : json(url.endsWith("/video_stories") && calls.length === 1 ? { video_id: "v1" } : { success: true })));
    const r = await facebookPublisher.publish({ post: post("facebook", { story: true }), video: vid, file: { ...src("v"), mime: "video/mp4" }, accessToken: "t", accountId: "pg", env, f });
    const fin = calls[calls.length - 1]!;
    expect(fin.url).toContain("/pg/video_stories");
    expect([fin.body.get("upload_phase"), fin.body.get("description"), fin.body.get("video_state")]).toEqual(["finish", null, null]);
    expect(r).toMatchObject({ state: "processing", publishRef: "v1" });
  });
});

describe("LinkedIn", () => {
  it("carousel: tải từng ảnh, tạo bài multiImage khi mọi ảnh sẵn sàng", async () => {
    let n = 0;
    const bodies: unknown[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      if (url.includes("initializeUpload")) return json({ value: { uploadUrl: "https://up.example/x", image: `urn:li:image:${++n}` } });
      if (init?.method === "PUT") return new Response(null, { status: 201 });
      if (url.includes("/images/")) return json({ status: "AVAILABLE" });
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(null, { status: 201, headers: { "x-restli-id": "urn:li:share:9" } });
    }) as unknown as typeof fetch;
    const r = await linkedinPublisher.publish({ post: post("linkedin"), video: img, file: src("a"), extra: [src("b")], accessToken: "t", accountId: "me", env: {}, f });
    expect((bodies[0] as { content: unknown }).content).toEqual({ multiImage: { images: [{ id: "urn:li:image:1" }, { id: "urn:li:image:2" }] } });
    expect(r.state).toBe("published");
  });
});
