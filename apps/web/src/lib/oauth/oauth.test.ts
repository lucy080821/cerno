import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { safeReturn, signState, stateSecret, verifyState } from "./state";
import { googleYoutube } from "./google";
import { getProvider } from "./registry";
import { OAuthError } from "./types";
import { expiryMs, looksRevoked, tiktokShop } from "./tiktok-shop";

const KEY = Buffer.alloc(32, 7).toString("base64");
const secret = stateSecret({ TOKEN_ENCRYPTION_KEY: KEY });
const ENV = { GOOGLE_CLIENT_ID: "cid", GOOGLE_CLIENT_SECRET: "sec" };

describe("state", () => {
  it("state mang theo kênh và vẫn bị từ chối khi bị sửa", () => {
    const t = signState({ provider: "tiktok", userId: "u1", returnTo: "/publish", channelId: "11111111-1111-1111-1111-111111111111" }, secret);
    expect(verifyState(t, secret)?.c).toBe("11111111-1111-1111-1111-111111111111");
    expect(verifyState(signState({ provider: "tiktok", userId: "u1", returnTo: "/publish" }, secret), secret)?.c).toBeUndefined();
    const [body, sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body!, "base64url").toString()), c: "22222222-2222-2222-2222-222222222222" })).toString("base64url");
    expect(verifyState(`${forged}.${sig}`, secret)).toBeNull();
  });
  it("ký rồi kiểm lại được, hết hạn sau 10 phút", () => {
    const t = signState({ provider: "google_youtube", userId: "u1", returnTo: "/sources", now: 1000 }, secret);
    expect(verifyState(t, secret, 1000)).toMatchObject({ p: "google_youtube", u: "u1", r: "/sources" });
    expect(verifyState(t, secret, 1000 + 10 * 60 * 1000 + 1)).toBeNull();
  });
  it("từ chối chữ ký sai, nội dung bị sửa và khoá khác", () => {
    const t = signState({ provider: "p", userId: "u1", returnTo: "/sources" }, secret);
    const [body, sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ p: "p", u: "attacker", r: "/sources", x: Date.now() + 1e6, n: "x" })).toString("base64url");
    expect(verifyState(`${forged}.${sig}`, secret)).toBeNull();
    expect(verifyState(`${body}.${sig}x`, secret)).toBeNull();
    expect(verifyState(t, stateSecret({ TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64") }))).toBeNull();
    expect(verifyState("rac", secret)).toBeNull();
    expect(verifyState(null, secret)).toBeNull();
    expect(verifyState(`${body}.${sig}.extra`, secret)).toBeNull();
    // Chữ ký đúng nhưng nội dung không phải JSON hợp lệ.
    const junk = Buffer.from("not json").toString("base64url");
    const goodSig = createHmac("sha256", secret).update(junk).digest("base64url");
    expect(verifyState(`${junk}.${goodSig}`, secret)).toBeNull();
  });
  it("thiếu khoá mã hoá thì báo lỗi rõ ràng", () => {
    expect(() => stateSecret({})).toThrow();
  });
  it("chỉ quay về các trang cho phép", () => {
    expect(safeReturn("/dashboards")).toBe("/dashboards");
    expect(safeReturn("https://evil.com")).toBe("/sources");
    expect(safeReturn("//evil.com")).toBe("/sources");
    expect(safeReturn(null)).toBe("/sources");
  });
});

describe("provider google_youtube", () => {
  it("có trong registry, tên lạ thì không (kể cả tên của Object.prototype)", () => {
    expect(getProvider("google_youtube")).toBe(googleYoutube);
    expect(getProvider("tiktok_ads")).toBeNull();
    expect(getProvider("constructor")).toBeNull();
    expect(getProvider("__proto__")).toBeNull();
  });
  it("URL cấp quyền xin đủ hai quyền, offline, và không chứa client secret", () => {
    const u = new URL(googleYoutube.authorizeUrl({ redirectUri: "https://x.vn/cb", state: "S", env: ENV }));
    expect(u.searchParams.get("client_id")).toBe("cid");
    expect(u.searchParams.get("access_type")).toBe("offline");
    expect(u.searchParams.get("prompt")).toBe("consent");
    expect(u.searchParams.get("state")).toBe("S");
    expect(u.searchParams.get("scope")).toContain("yt-analytics.readonly");
    expect(u.searchParams.get("scope")).toContain("youtube.readonly");
    expect(u.toString()).not.toContain("sec");
  });
  it("đổi mã lấy token và đọc các quyền được cấp", async () => {
    let sent = "";
    const f = (async (_u: string, init: RequestInit) => {
      sent = String(init.body);
      return new Response(JSON.stringify({ access_token: "A", refresh_token: "R", expires_in: 3600, scope: "a b" }), { status: 200 });
    }) as unknown as typeof fetch;
    const t = await googleYoutube.exchange({ code: "C", redirectUri: "https://x.vn/cb", env: ENV, f });
    expect(t).toMatchObject({ accessToken: "A", refreshToken: "R", scopes: ["a", "b"] });
    expect(t.expiresAt).toBeGreaterThan(Date.now());
    expect(sent).toContain("grant_type=authorization_code");
  });
  it("invalid_grant → revoked; lỗi khác → failed và không lộ nội dung phản hồi", async () => {
    const grant = (async () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 })) as unknown as typeof fetch;
    await expect(googleYoutube.refresh({ refreshToken: "R", env: ENV, f: grant })).rejects.toMatchObject({ code: "revoked" });
    const other = (async () => new Response(JSON.stringify({ error: "invalid_client", error_description: "SECRET-DETAIL" }), { status: 401 })) as unknown as typeof fetch;
    const e = (await googleYoutube.refresh({ refreshToken: "R", env: ENV, f: other }).catch((x) => x)) as OAuthError;
    expect(e.code).toBe("failed");
    expect(e.message).not.toContain("SECRET-DETAIL");
  });
  it("nhận diện kênh; tài khoản không có kênh thì báo no_account", async () => {
    const ok = (async () => new Response(JSON.stringify({ items: [{ id: "UCx", snippet: { title: "Kênh A" } }] }), { status: 200 })) as unknown as typeof fetch;
    await expect(googleYoutube.identify!({ accessToken: "A", f: ok })).resolves.toEqual({ accountId: "UCx", accountName: "Kênh A" });
    const none = (async () => new Response(JSON.stringify({ items: [] }), { status: 200 })) as unknown as typeof fetch;
    await expect(googleYoutube.identify!({ accessToken: "A", f: none })).rejects.toMatchObject({ code: "no_account" });
  });
  it("chỉ cấu hình khi có cả client id và secret", () => {
    expect(googleYoutube.configured(ENV)).toBe(true);
    expect(googleYoutube.configured({ GOOGLE_CLIENT_ID: "x" })).toBe(false);
  });
});

describe("provider tiktok_shop", () => {
  const TT = { TIKTOK_SHOP_APP_KEY: "key1", TIKTOK_SHOP_APP_SECRET: "secret1", TIKTOK_SHOP_SERVICE_ID: "svc1" };
  const ok = (data: object) => (async () => new Response(JSON.stringify({ code: 0, message: "success", data }), { status: 200 })) as unknown as typeof fetch;

  it("có trong registry; id hợp ràng buộc của DB", () => {
    expect(getProvider("tiktok_shop")).toBe(tiktokShop);
    expect(tiktokShop.id).toMatch(/^[a-z][a-z0-9_]{1,30}$/);
  });
  it("chỉ cấu hình khi có đủ app key, app secret và service id", () => {
    expect(tiktokShop.configured(TT)).toBe(true);
    expect(tiktokShop.configured({ ...TT, TIKTOK_SHOP_SERVICE_ID: " " })).toBe(false);
    expect(tiktokShop.configured({ TIKTOK_SHOP_APP_KEY: "k" })).toBe(false);
  });
  it("URL cấp quyền chỉ có service_id + state, không lộ app secret", () => {
    const u = new URL(tiktokShop.authorizeUrl({ redirectUri: "https://x.vn/cb", state: "S", env: TT }));
    expect(u.origin + u.pathname).toBe("https://services.tiktokshop.com/open/authorize");
    expect(u.searchParams.get("service_id")).toBe("svc1");
    expect(u.searchParams.get("state")).toBe("S");
    expect(u.toString()).not.toContain("secret1");
  });
  it("đổi mã: gửi auth_code, trả token + tài khoản lấy từ open_id/seller_name", async () => {
    let url = "";
    const f = (async (u: string) => {
      url = u;
      return new Response(JSON.stringify({ code: 0, data: { access_token: "A", access_token_expire_in: 4102444800, refresh_token: "R", open_id: "oid", seller_name: "Shop Qilin", granted_scopes: ["seller.order.info", 5] } }), { status: 200 });
    }) as unknown as typeof fetch;
    const t = await tiktokShop.exchange({ code: "C", redirectUri: "https://x.vn/cb", env: TT, f });
    expect(t).toMatchObject({ accessToken: "A", refreshToken: "R", scopes: ["seller.order.info"], account: { accountId: "oid", accountName: "Shop Qilin" } });
    expect(t.expiresAt).toBe(4102444800 * 1000);
    const q = new URL(url).searchParams;
    expect(q.get("auth_code")).toBe("C");
    expect(q.get("grant_type")).toBe("authorized_code");
    expect(q.get("app_key")).toBe("key1");
  });
  it("thiếu open_id hoặc access_token thì từ chối thay vì lưu kết nối hỏng", async () => {
    await expect(tiktokShop.exchange({ code: "C", redirectUri: "", env: TT, f: ok({ access_token: "A" }) })).rejects.toMatchObject({ code: "failed" });
    await expect(tiktokShop.exchange({ code: "C", redirectUri: "", env: TT, f: ok({ open_id: "o" }) })).rejects.toMatchObject({ code: "failed" });
  });
  it("làm mới: refresh token hết hạn → revoked; lỗi khác (kể cả HTTP 500, mạng) → failed và không lộ nội dung", async () => {
    const expired = (async () => new Response(JSON.stringify({ code: 105002, message: "refresh_token expired" }), { status: 200 })) as unknown as typeof fetch;
    await expect(tiktokShop.refresh({ refreshToken: "R", env: TT, f: expired })).rejects.toMatchObject({ code: "revoked" });
    const other = (async () => new Response(JSON.stringify({ code: 1, message: "SECRET-DETAIL internal" }), { status: 500 })) as unknown as typeof fetch;
    const e = (await tiktokShop.refresh({ refreshToken: "R", env: TT, f: other }).catch((x) => x)) as OAuthError;
    expect(e.code).toBe("failed");
    expect(e.message).not.toContain("SECRET-DETAIL");
    const down = (async () => { throw new Error("boom app_secret=secret1"); }) as unknown as typeof fetch;
    const d = (await tiktokShop.refresh({ refreshToken: "R", env: TT, f: down }).catch((x) => x)) as OAuthError;
    expect(d.code).toBe("failed");
    expect(d.message).not.toContain("secret1");
  });
  it("lỗi khi ĐỔI MÃ (mã dùng rồi/sai) không bị coi là thu hồi quyền", async () => {
    const bad = (async () => new Response(JSON.stringify({ code: 105001, message: "auth_code expired" }), { status: 200 })) as unknown as typeof fetch;
    await expect(tiktokShop.exchange({ code: "C", redirectUri: "", env: TT, f: bad })).rejects.toMatchObject({ code: "failed" });
  });
  it("hạn token: mốc Unix hoặc số giây còn lại; vô nghĩa thì 1 giờ", () => {
    expect(expiryMs(2_000_000_000, 5)).toBe(2_000_000_000_000);
    expect(expiryMs(600, 1000)).toBe(1000 + 600_000);
    expect(expiryMs(undefined, 1000)).toBe(1000 + 3_600_000);
    expect(expiryMs(-5, 1000)).toBe(1000 + 3_600_000);
    expect(looksRevoked("Refresh token is invalid")).toBe(true);
    expect(looksRevoked("rate limited")).toBe(false);
  });
});
