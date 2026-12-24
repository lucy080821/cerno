import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isAdminHost } from "./host";
import { ADMIN_ROLES, can, FEATURES, parseOverrides, permsOf, setPerm, type AdminPermission, type AdminRole, type RoleOverrides } from "./roles";
import { parseTrialInput, trialDaysLeft } from "./trial";

describe("isAdminHost", () => {
  it("chỉ admin.<gốc>", () => {
    expect(isAdminHost("admin.cerno.cloud", "cerno.cloud")).toBe(true);
    expect(isAdminHost("ADMIN.cerno.cloud:443", "cerno.cloud")).toBe(true);
    expect(isAdminHost("admin.localhost:3000", null)).toBe(true);
    expect(isAdminHost("cerno.cloud", "cerno.cloud")).toBe(false);
    expect(isAdminHost("social.cerno.cloud", "cerno.cloud")).toBe(false);
    expect(isAdminHost("admin.evil.com", "cerno.cloud")).toBe(false);
    expect(isAdminHost("a.admin.cerno.cloud", "cerno.cloud")).toBe(false);
    expect(isAdminHost(null, "cerno.cloud")).toBe(false);
  });
});

describe("phân quyền", () => {
  const has = (role: AdminRole, perm: AdminPermission, o: RoleOverrides = {}) => can({ perms: permsOf(role, o) }, perm);
  it("mặc định", () => {
    expect(permsOf("viewer", {})).toEqual(["overview.view", "revenue.view", "users.view", "usage.view", "claude.view", "infra.view", "report.view", "workspaces.view", "notify.view", "settings.view"]);
    // Analyst không vào các trang hiện email và tên workspace.
    expect(permsOf("analyst", {})).toEqual(["report.view", "sql.run"]);
    expect(permsOf("marketing", {})).toEqual(["overview.view", "usage.view", "report.view", "notify.view", "notify.edit"]);
    expect(permsOf("tech", {})).toEqual(["overview.view", "usage.view", "claude.view", "infra.view", "report.view"]);
    expect(has("admin", "trial.edit")).toBe(true);
    expect(has("admin", "sql.run")).toBe(false);
    expect(has("support", "plan.edit")).toBe(true);
    expect(has("support", "notify.edit")).toBe(false);
    expect(has("billing", "audit.view")).toBe(false);
    expect(has("auditor", "audit.view")).toBe(true);
    expect(can(null, "report.view")).toBe(false);
  });
  it("vai trò trong mã khớp ràng buộc của database", () => {
    const sql = readFileSync(new URL("../../../../../supabase/migrations/0055_admin_roles.sql", import.meta.url), "utf8");
    expect([...sql.slice(sql.indexOf("check (role in")).matchAll(/'(\w+)'/g)].map((m) => m[1])).toEqual([...ADMIN_ROLES]);
  });
  it("chủ sở hữu luôn đủ quyền, quyền quản lý admin không cấp cho ai khác", () => {
    const o = parseOverrides({ owner: { "sql.run": false }, admin: { "team.manage": true, "la.gi": true }, hacker: { "sql.run": true } })!;
    expect(o).toEqual({});
    expect(permsOf("owner", { owner: { "sql.run": false } })).toHaveLength(FEATURES.length);
    expect(has("admin", "team.manage", { admin: { "team.manage": true } })).toBe(false);
  });
  it("bật kéo theo quyền cần có trước, tắt kéo theo quyền dựa vào nó", () => {
    const on = setPerm({}, "analyst", "plan.edit", true);
    expect(on).toEqual({ analyst: { "workspaces.view": true, "plan.edit": true } });
    const off = setPerm({}, "admin", "settings.view", false);
    for (const p of ["settings.view", "trial.edit", "signup.edit", "audit.view"] as const) expect(has("admin", p, off)).toBe(false);
    expect(has("admin", "plan.edit", off)).toBe(true);
    expect(has("support", "plan.edit", { support: { "workspaces.view": false } })).toBe(false);
  });
  it("về đúng mặc định thì không còn gì để lưu; dữ liệu hỏng thì null", () => {
    expect(setPerm(setPerm({}, "viewer", "sql.run", true), "viewer", "sql.run", false)).toEqual({});
    for (const bad of [null, "x", 1, []]) expect(parseOverrides(bad)).toBeNull();
  });
});

describe("parseTrialInput", () => {
  const now = new Date("2026-12-14T03:00:00Z"); // 10:00 14/12 giờ VN
  it("nhận ngày hợp lệ", () => expect(parseTrialInput("2026-12-31", now)).toEqual({ ok: true, value: "2026-12-31" }));
  it("hôm nay vẫn hợp lệ, hôm qua thì không", () => {
    expect(parseTrialInput("2026-12-14", now).ok).toBe(true);
    expect(parseTrialInput("2026-12-13", now).ok).toBe(false);
  });
  it("trống hoặc off = tắt", () => {
    expect(parseTrialInput("", now)).toEqual({ ok: true, value: "off" });
    expect(parseTrialInput("OFF", now)).toEqual({ ok: true, value: "off" });
    expect(parseTrialInput(undefined, now)).toEqual({ ok: true, value: "off" });
  });
  it("từ chối sai định dạng, ngày không có thật, quá 1 năm", () => {
    expect(parseTrialInput("31/12/2026", now).ok).toBe(false);
    expect(parseTrialInput("2026-02-30", now).ok).toBe(false);
    expect(parseTrialInput("2028-01-01", now).ok).toBe(false);
  });
  it("qua nửa đêm giờ VN thì tính ngày mới", () => {
    const late = new Date("2026-12-14T18:00:00Z"); // 01:00 15/12 giờ VN
    expect(parseTrialInput("2026-12-14", late).ok).toBe(false);
  });
});

describe("trialDaysLeft", () => {
  const now = new Date("2026-12-14T03:00:00Z");
  it("đếm ngày", () => {
    expect(trialDaysLeft("2026-12-31", now)).toBe(17);
    expect(trialDaysLeft("2026-12-14", now)).toBe(0);
    expect(trialDaysLeft("off", now)).toBeNull();
    expect(trialDaysLeft("2026-12-01", now)).toBeNull();
    expect(trialDaysLeft(null, now)).toBeNull();
  });
});
