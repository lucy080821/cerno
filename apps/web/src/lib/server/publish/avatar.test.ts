import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { allowedImageUrl, avatarUrlFor, cachedAvatar, fetchAvatarImage, rememberAvatar } from "./avatar";

const json = (body: unknown, ok = true) => new Response(JSON.stringify(body), { status: ok ? 200 : 400, headers: { "content-type": "application/json" } });

describe("allowedImageUrl", () => {
  it("chỉ nhận https của CDN nền tảng", () => {
    expect(allowedImageUrl("https://scontent.xx.fbcdn.net/a.jpg")).toBeTruthy();
    expect(allowedImageUrl("https://yt3.ggpht.com/x")).toBeTruthy();
    expect(allowedImageUrl("https://p16-sign-sg.tiktokcdn.com/x")).toBeTruthy();
    expect(allowedImageUrl("https://p77-sign-va.tiktokcdn-us.com/x")).toBeTruthy();
    expect(allowedImageUrl("https://media.licdn.com/x")).toBeTruthy();
    expect(allowedImageUrl("http://scontent.xx.fbcdn.net/a.jpg")).toBeNull();
    expect(allowedImageUrl("https://evil.com/fbcdn.net")).toBeNull();
    expect(allowedImageUrl("https://fbcdn.net.evil.com/a")).toBeNull();
    expect(allowedImageUrl("https://169.254.169.254/")).toBeNull();
    expect(allowedImageUrl(42)).toBeNull();
  });
});

describe("avatarUrlFor", () => {
  it("Facebook Page: /picture redirect=false", async () => {
    const f = vi.fn(async (u: string | URL | Request) => {
      expect(String(u)).toContain("/123/picture?type=large&redirect=false");
      return json({ data: { url: "https://scontent.xx.fbcdn.net/p.jpg" } });
    });
    expect(await avatarUrlFor("facebook_pages", "123", "tok", {}, f as unknown as typeof fetch)).toBe("https://scontent.xx.fbcdn.net/p.jpg");
  });
  it("YouTube: chọn đúng kênh", async () => {
    const f = vi.fn(async () =>
      json({ items: [{ id: "UCa", snippet: { thumbnails: { default: { url: "https://yt3.ggpht.com/a" } } } }, { id: "UCb", snippet: { thumbnails: { medium: { url: "https://yt3.ggpht.com/b" } } } }] }),
    );
    expect(await avatarUrlFor("google_youtube_publish", "UCb", "tok", {}, f as unknown as typeof fetch)).toBe("https://yt3.ggpht.com/b");
  });
  it("Instagram, TikTok, LinkedIn", async () => {
    const ig = vi.fn(async () => json({ profile_picture_url: "https://scontent.cdninstagram.com/i.jpg" }));
    expect(await avatarUrlFor("instagram", "1784", "t", {}, ig as unknown as typeof fetch)).toContain("cdninstagram");
    expect(String((ig.mock.calls[0] as unknown[])[0])).toContain("graph.facebook.com/v25.0/1784?fields=profile_picture_url");
    const tt = vi.fn(async () => json({ data: { user: { avatar_url: "https://p16-sign.tiktokcdn-eu.com/a" } } }));
    expect(await avatarUrlFor("tiktok", "1", "t", {}, tt as unknown as typeof fetch)).toContain("tiktokcdn-eu");
    const li = vi.fn(async () => json({ picture: "https://media.licdn.com/p" }));
    expect(await avatarUrlFor("linkedin", "1", "t", {}, li as unknown as typeof fetch)).toContain("licdn");
  });
  it("link lạ hoặc lỗi → null", async () => {
    const bad = vi.fn(async () => json({ profile_picture_url: "https://attacker.example/x.jpg" }));
    expect(await avatarUrlFor("instagram", "1", "t", {}, bad as unknown as typeof fetch)).toBeNull();
    const err = vi.fn(async () => json({}, false));
    expect(await avatarUrlFor("facebook_pages", "1", "t", {}, err as unknown as typeof fetch)).toBeNull();
    const boom = vi.fn(async () => { throw new Error("net"); });
    expect(await avatarUrlFor("linkedin", "1", "t", {}, boom as unknown as typeof fetch)).toBeNull();
  });
});

describe("fetchAvatarImage", () => {
  it("chỉ nhận ảnh, giới hạn kích thước", async () => {
    const ok = vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/jpeg" } }));
    expect((await fetchAvatarImage("https://x.fbcdn.net/a", ok as unknown as typeof fetch))?.type).toBe("image/jpeg");
    const html = vi.fn(async () => new Response("<html>", { headers: { "content-type": "text/html" } }));
    expect(await fetchAvatarImage("https://x.fbcdn.net/a", html as unknown as typeof fetch)).toBeNull();
    const big = vi.fn(async () => new Response(new Uint8Array(3 * 1024 * 1024), { headers: { "content-type": "image/png" } }));
    expect(await fetchAvatarImage("https://x.fbcdn.net/a", big as unknown as typeof fetch)).toBeNull();
  });
});

describe("bộ nhớ", () => {
  it("nhớ ảnh 6 giờ, nhớ 'không có ảnh' 30 phút", () => {
    rememberAvatar("a", { bytes: new Uint8Array([1]), type: "image/png" }, 0);
    expect(cachedAvatar("a", 60_000)).toBeTruthy();
    expect(cachedAvatar("a", 7 * 3600_000)).toBeUndefined();
    rememberAvatar("b", null, 0);
    expect(cachedAvatar("b", 60_000)).toBeNull();
    expect(cachedAvatar("b", 31 * 60_000)).toBeUndefined();
  });
});
