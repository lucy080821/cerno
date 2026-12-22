import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseSignupEmails, signupEmails } from "./signup-notify";
import { cleanSource, describeSource } from "@/lib/auth/source";
import { sendSignupNotices } from "@/lib/server/admin/signup-notify";
import { signupEmail, type SignupRow } from "@/lib/server/mail/signup-mail";

vi.mock("server-only", () => ({}));
afterEach(() => vi.unstubAllEnvs());

const now = new Date("2026-12-22T03:00:00Z");
const row: SignupRow = { user_id: "u1", email: "a+b@x.vn", name: "<b>An</b>", provider: "email", source: "facebook / cpc", created_at: "2026-12-22T02:30:00Z", workspace_name: "An – cá nhân", plan: "free", plan_until: null, nth: 5, today: 1, this_month: 3 };

describe("email nhận", () => {
  it("tách, chuẩn hoá, bỏ trùng; trống = off", () => {
    expect(parseSignupEmails(" A@x.vn; b@y.vn,a@x.vn ")).toEqual({ ok: true, value: "a@x.vn,b@y.vn" });
    expect(parseSignupEmails("")).toEqual({ ok: true, value: "off" });
    expect(parseSignupEmails("sai").ok).toBe(false);
    expect(parseSignupEmails(Array.from({ length: 11 }, (_, i) => `a${i}@x.vn`).join(",")).ok).toBe(false);
    expect(signupEmails("off")).toEqual([]);
    expect(signupEmails("a@x.vn,b@y.vn")).toHaveLength(2);
  });
});

describe("nguồn truy cập", () => {
  const src = (q: string, ref: string) => describeSource(q, ref, "cerno.cloud", "cerno.cloud");
  it("UTM > mã quảng cáo > trang giới thiệu > direct", () => {
    expect(src("?utm_source=facebook&utm_medium=cpc&fbclid=1", "https://l.facebook.com/")).toBe("facebook / cpc");
    expect(src("?fbclid=1", "")).toBe("facebook");
    expect(src("", "https://www.google.com/")).toBe("www.google.com");
    expect(src("", "https://social.cerno.cloud/")).toBe("direct");
    expect(src("", "")).toBe("direct");
    expect(describeSource("", "http://localhost:3000/", "localhost", null)).toBe("direct");
    expect(cleanSource("a\r\nb")).toBe("a b");
  });
});

describe("thư báo", () => {
  it("song ngữ, đủ thông tin, thoát HTML, ghi hạn dùng thử", () => {
    vi.stubEnv("TRIAL_ALL_PAID_UNTIL", "2026-12-31");
    const m = signupEmail(row, "https://admin.cerno.cloud", now);
    expect(m.text).toContain("22/12/2026 09:30");
    expect(m.text).toContain("Paid plan trial until the end of 31/12/2026");
    expect(m.text).toContain("https://admin.cerno.cloud/admin/workspaces?q=a%2Bb%40x.vn");
    expect(m.html).not.toContain("<b>An</b>");
    vi.stubEnv("TRIAL_ALL_PAID_UNTIL", "off");
    expect(signupEmail(row, null, now).text).toContain("Miễn phí / Free");
  });

  it("chỉ đánh dấu đã báo khi gửi được", async () => {
    const eq = vi.fn(async () => ({ error: null }));
    const db = { rpc: async () => ({ data: [row, { ...row, user_id: "u2" }], error: null }), from: () => ({ update: () => ({ eq }) }) } as unknown as SupabaseClient;
    const send = vi.fn().mockResolvedValueOnce({ ok: false, code: "send_failed" }).mockResolvedValueOnce({ ok: true });
    expect(await sendSignupNotices(db, ["a@x.vn"], send, now)).toBe(1);
    expect(eq.mock.calls).toEqual([["user_id", "u2"]]);
  });
});
