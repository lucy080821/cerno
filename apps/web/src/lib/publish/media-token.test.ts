import { describe, expect, it } from "vitest";
import { MEDIA_TTL_MS, createMediaToken, mediaSecret, mediaUrl, verifyMedia, verifyMediaToken } from "./media-token";

const secret = mediaSecret({ TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64") });
const path = "11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222-0a1b2c3d.jpg";

describe("link proxy ảnh có chữ ký", () => {
  it("mã đúng mở được đúng file, hết hạn thì không", () => {
    const t = createMediaToken(path, secret, 1000);
    expect(verifyMediaToken(t, secret, 2000)).toBe(path);
    expect(verifyMediaToken(t, secret, 1000 + MEDIA_TTL_MS + 1000)).toBeNull();
  });
  it("sửa nội dung hoặc chữ ký, hoặc khoá khác → từ chối", () => {
    const t = createMediaToken(path, secret, 0);
    const [body, sig] = t.split(".");
    const other = mediaSecret({ TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 8).toString("base64") });
    expect(verifyMediaToken(t, other, 0)).toBeNull();
    expect(verifyMediaToken(`${body}x.${sig}`, secret, 0)).toBeNull();
    const forged = Buffer.from(JSON.stringify({ p: path.replace("0a1b2c3d", "ffffffff"), x: 9e12 })).toString("base64url");
    expect(verifyMediaToken(`${forged}.${sig}`, secret, 0)).toBeNull();
    expect(verifyMediaToken(null, secret)).toBeNull();
    expect(verifyMediaToken("../../etc", secret)).toBeNull();
  });
  it("chỉ nhận đường dẫn ảnh JPEG trong thư viện", () => {
    expect(() => createMediaToken("w/v.mp4", secret)).toThrow();
    expect(() => createMediaToken("../x.jpg", secret)).toThrow();
  });
  it("link chỉ dựng trên địa chỉ https", () => {
    expect(mediaUrl("https://cerno.cloud/x", path, secret, 0)).toMatch(/^https:\/\/cerno\.cloud\/api\/publish\/media\/[\w-]+\.[\w-]+$/);
    expect(mediaUrl("http://localhost:3000", path, secret)).toBeNull();
    expect(mediaUrl(undefined, path, secret)).toBeNull();
  });
  it("khoá sai độ dài → lỗi", () => {
    expect(() => mediaSecret({ TOKEN_ENCRYPTION_KEY: "abc" })).toThrow();
  });
  it("video: mã mang dung lượng, sửa dung lượng thì hỏng chữ ký", () => {
    const vp = "11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222.mp4#p3";
    const t = createMediaToken(vp, secret, 0, 123456);
    expect(verifyMedia(t, secret, 0)).toEqual({ path: vp, size: 123456 });
    expect(() => createMediaToken(vp, secret, 0)).toThrow();
    for (const p of [vp.replace("#p3", ""), vp.replace(".mp4#p3", "-sub.mp4")]) expect(verifyMedia(createMediaToken(p, secret, 0, 10), secret, 0)).toEqual({ path: p, size: 10 });
    const [, sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ p: vp, x: 9e12, s: 999999999 })).toString("base64url");
    expect(verifyMedia(`${forged}.${sig}`, secret, 0)).toBeNull();
    expect(verifyMedia(createMediaToken(path, secret, 0), secret, 0)).toEqual({ path, size: null });
  });
});
