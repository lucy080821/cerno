import { describe, expect, it } from "vitest";
import { decodeFbRefresh, encodeFbRefresh, facebookPages } from "./facebook";
import { googleYoutubePublish, YT_UPLOAD } from "./google-publish";
import { getProvider } from "./registry";
import { safeReturn } from "./state";
import { parseTiktokToken, tiktok } from "./tiktok";
import { OAuthError } from "./types";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("đăng ký nhà cung cấp đăng bài", () => {
  it("ba provider mới có trong registry, /publish là trang quay về hợp lệ", () => {
    for (const id of ["google_youtube_publish", "facebook_pages", "tiktok"]) expect(getProvider(id)?.id).toBe(id);
    expect(safeReturn("/publish")).toBe("/publish");
  });
});

describe("google_youtube_publish", () => {
  it("xin quyền upload + readonly, offline", () => {
    const u = new URL(googleYoutubePublish.authorizeUrl({ redirectUri: "https://x/cb", state: "s", env: { GOOGLE_CLIENT_ID: "cid" } }));
    expect(u.searchParams.get("scope")).toContain(YT_UPLOAD);
    expect(u.searchParams.get("access_type")).toBe("offline");
  });
});

describe("tiktok", () => {
  it("authorizeUrl dùng client_key và scope cách nhau dấu phẩy", () => {
    const u = new URL(tiktok.authorizeUrl({ redirectUri: "https://x/cb", state: "s", env: { TIKTOK_CLIENT_KEY: "ck" } }));
    expect(u.origin + u.pathname).toBe("https://www.tiktok.com/v2/auth/authorize/");
    expect(u.searchParams.get("client_key")).toBe("ck");
    expect(u.searchParams.get("scope")).toBe("user.info.basic,video.publish");
  });
  it("đọc token, scope cách nhau dấu phẩy; refresh hỏng → revoked; đổi mã hỏng → failed", () => {
    const t = parseTiktokToken({ access_token: "a", refresh_token: "r", expires_in: 86400, scope: "user.info.basic,video.publish" }, true, 0, false);
    expect(t).toMatchObject({ accessToken: "a", refreshToken: "r", expiresAt: 86400_000, scopes: ["user.info.basic", "video.publish"] });
    expect(() => parseTiktokToken({ error: "invalid_grant" }, false, 0, true)).toThrow(expect.objectContaining({ code: "revoked" }));
    expect(() => parseTiktokToken({ error: "invalid_grant" }, false, 0, false)).toThrow(expect.objectContaining({ code: "failed" }));
  });
  it("identify đọc open_id + tên hiển thị", async () => {
    const f = (async () => json({ data: { user: { open_id: "oid", display_name: "Shop A" } }, error: { code: "ok" } })) as unknown as typeof fetch;
    expect(await tiktok.identify!({ accessToken: "a", f })).toEqual({ accountId: "oid", accountName: "Shop A" });
  });
});

describe("facebook_pages", () => {
  const env = { META_APP_ID: "app", META_APP_SECRET: "sec", META_GRAPH_VERSION: "v25.0" };
  it("đổi mã → token dài hạn, quyền lấy từ /me/permissions", async () => {
    const calls: string[] = [];
    const f = (async (url: string) => {
      calls.push(url);
      if (url.includes("fb_exchange_token")) return json({ access_token: "LONG", expires_in: 5_000_000 });
      if (url.includes("/oauth/access_token")) return json({ access_token: "SHORT" });
      if (url.includes("/me/permissions")) return json({ data: [{ permission: "pages_show_list", status: "granted" }, { permission: "publish_video", status: "declined" }] });
      return json({}, 404);
    }) as unknown as typeof fetch;
    const t = await facebookPages.exchange({ code: "c", redirectUri: "https://x/cb", env, f });
    expect(t.accessToken).toBe("LONG");
    expect(t.scopes).toEqual(["pages_show_list"]);
    expect(decodeFbRefresh(t.refreshToken!)).toEqual({ u: "LONG", p: undefined });
    expect(calls[0]).toContain("graph.facebook.com/v25.0/oauth/access_token");
  });
  it("listAccounts: mỗi Page một tài khoản, bỏ Page không có quyền tạo nội dung", async () => {
    const f = (async () =>
      json({ data: [{ id: "p1", name: "Shop 1", access_token: "PT1", tasks: ["CREATE_CONTENT", "MODERATE"] }, { id: "p2", name: "Shop 2", access_token: "PT2", tasks: ["ANALYZE"] }] })) as unknown as typeof fetch;
    const pages = await facebookPages.listAccounts!({ tokens: { accessToken: "U", expiresAt: 0, scopes: ["x"] }, env, f });
    expect(pages.map((p) => p.accountId)).toEqual(["p1"]);
    expect(pages[0]!.tokens.accessToken).toBe("PT1");
    expect(decodeFbRefresh(pages[0]!.tokens.refreshToken!)).toEqual({ u: "U", p: "p1" });
  });
  it("listAccounts: /me/accounts rỗng (Business Login) thì lấy Page từ granular_scopes", async () => {
    const calls: string[] = [];
    const f = (async (u: string) => {
      calls.push(u);
      if (u.includes("/me/accounts")) return json({ data: [] });
      if (u.includes("/debug_token")) return json({ data: { granular_scopes: [{ scope: "pages_show_list", target_ids: ["555"] }, { scope: "pages_manage_posts", target_ids: ["555"] }] } });
      if (u.includes("/555?") && u.includes("tasks")) return json({ error: { code: 100, message: "tasks needs permission" } }, 400);
      if (u.includes("/555?")) return json({ id: "555", name: "Tiếng Anh", access_token: "PT5" });
      return json({ error: { code: 100 } }, 400);
    }) as unknown as typeof fetch;
    const pages = await facebookPages.listAccounts!({ tokens: { accessToken: "U", expiresAt: 0, scopes: [] }, env, f });
    expect(pages.map((p) => [p.accountId, p.accountName, p.tokens.accessToken])).toEqual([["555", "Tiếng Anh", "PT5"]]);
    expect(calls.filter((c) => c.includes("/555?"))).toHaveLength(2);
  });
  it("refresh lấy lại Page token; lỗi 190 → revoked", async () => {
    const ok = (async () => json({ access_token: "NEW" })) as unknown as typeof fetch;
    expect((await facebookPages.refresh({ refreshToken: encodeFbRefresh("U", "p1"), env, f: ok })).accessToken).toBe("NEW");
    const bad = (async () => json({ error: { code: 190, message: "expired" } }, 400)) as unknown as typeof fetch;
    await expect(facebookPages.refresh({ refreshToken: encodeFbRefresh("U", "p1"), env, f: bad })).rejects.toBeInstanceOf(OAuthError);
    await expect(facebookPages.refresh({ refreshToken: encodeFbRefresh("U", "p1"), env, f: bad })).rejects.toMatchObject({ code: "revoked" });
  });
  it("xin quyền bằng scope, hoặc config_id khi có META_LOGIN_CONFIG_ID; không xin publish_video", () => {
    const a = new URL(facebookPages.authorizeUrl({ redirectUri: "https://x/cb", state: "s", env }));
    expect(a.searchParams.get("scope")).toBe("pages_show_list,pages_read_engagement,pages_manage_posts,read_insights");
    const b = new URL(facebookPages.authorizeUrl({ redirectUri: "https://x/cb", state: "s", env: { ...env, META_LOGIN_CONFIG_ID: "123456" } }));
    expect(b.searchParams.get("config_id")).toBe("123456");
    expect(b.searchParams.get("scope")).toBeNull();
  });
  it("không có revoke (thu hồi ở Facebook ảnh hưởng mọi Page)", () => {
    expect(facebookPages.revoke).toBeUndefined();
  });
});

describe("returnUrl", () => {
  it("/publish quay về subdomain social, trang khác giữ host gốc", async () => {
    const { returnUrl } = await import("./state");
    expect(returnUrl("https://cerno.cloud", "/publish?oauth_pick=x", "cerno.cloud")).toBe("https://social.cerno.cloud/publish?oauth_pick=x");
    expect(returnUrl("https://cerno.cloud", "/sources?connected=y", "cerno.cloud")).toBe("https://cerno.cloud/sources?connected=y");
  });
});
