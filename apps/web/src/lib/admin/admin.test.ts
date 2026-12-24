import { describe, expect, it } from "vitest";
import { isAdminHost } from "./host";
import { can } from "./roles";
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

describe("can", () => {
  it("bảng quyền", () => {
    expect(can("owner", "team.manage")).toBe(true);
    expect(can("admin", "team.manage")).toBe(false);
    expect(can("admin", "trial.edit")).toBe(true);
    expect(can("support", "trial.edit")).toBe(false);
    expect(can("admin", "notify.edit")).toBe(true);
    expect(can("support", "notify.edit")).toBe(false);
    expect(can("support", "plan.edit")).toBe(true);
    expect(can("viewer", "plan.edit")).toBe(false);
    expect(can("viewer", "view")).toBe(true);
    expect(can("billing", "plan.edit")).toBe(true);
    expect(can("billing", "audit.view")).toBe(false);
    expect(can("auditor", "audit.view")).toBe(true);
    expect(can("auditor", "plan.edit")).toBe(false);
    // Analyst chỉ có trình SQL: các trang khác hiện email và tên workspace.
    expect(can("analyst", "sql.run")).toBe(true);
    expect(can("analyst", "view")).toBe(false);
    expect(can("analyst", "report.view")).toBe(true);
    expect(can("viewer", "report.view")).toBe(true);
    expect(can("admin", "sql.run")).toBe(false);
    expect(can(null, "view")).toBe(false);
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
