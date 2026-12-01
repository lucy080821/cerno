import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { safeReturn, signState, stateSecret, verifyState } from "./state";
import { googleYoutube } from "./google";
import { getProvider } from "./registry";
import { OAuthError } from "./types";

const KEY = Buffer.alloc(32, 7).toString("base64");
const secret = stateSecret({ TOKEN_ENCRYPTION_KEY: KEY });
const ENV = { GOOGLE_CLIENT_ID: "cid", GOOGLE_CLIENT_SECRET: "sec" };

describe("state", () => {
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
    expect(getProvider("tiktok")).toBeNull();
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
    await expect(googleYoutube.identify({ accessToken: "A", f: ok })).resolves.toEqual({ accountId: "UCx", accountName: "Kênh A" });
    const none = (async () => new Response(JSON.stringify({ items: [] }), { status: 200 })) as unknown as typeof fetch;
    await expect(googleYoutube.identify({ accessToken: "A", f: none })).rejects.toMatchObject({ code: "no_account" });
  });
  it("chỉ cấu hình khi có cả client id và secret", () => {
    expect(googleYoutube.configured(ENV)).toBe(true);
    expect(googleYoutube.configured({ GOOGLE_CLIENT_ID: "x" })).toBe(false);
  });
});
