import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { anonymizeFeedback, purgeFeedbackImages } from "./feedback-images";

function fake(rows: unknown[], removeError: { message: string } | null = null) {
  const log = { removed: [] as string[], updates: [] as unknown[], before: "" };
  const q: Record<string, unknown> = {};
  Object.assign(q, {
    select: () => q, neq: () => q, eq: () => q, in: () => q,
    lt: (_c: string, v: string) => ((log.before = v), q),
    limit: () => q,
    update: (v: unknown) => (log.updates.push(v), q),
    then: (ok: (v: unknown) => unknown) => ok({ data: rows, error: null }),
  });
  const admin = { from: () => q, storage: { from: () => ({ remove: async (p: string[]) => (log.removed.push(...p), { error: removeError }) }) } } as unknown as SupabaseClient;
  return { admin, log };
}

describe("ảnh góp ý", () => {
  it("xoá ảnh quá 180 ngày rồi mới quên đường dẫn", async () => {
    const { admin, log } = fake([{ id: "a", images: ["a/1.jpg", "a/2.jpg"] }]);
    expect(await purgeFeedbackImages(admin, new Date("2027-06-30T00:00:00Z"))).toBe(1);
    expect(log).toEqual({ removed: ["a/1.jpg", "a/2.jpg"], updates: [{ images: [] }], before: "2027-01-01T00:00:00.000Z" });
  });
  it("xoá file lỗi thì giữ đường dẫn để lần sau thử lại", async () => {
    const { admin, log } = fake([{ id: "a", images: ["a/1.jpg"] }], { message: "x" });
    await expect(purgeFeedbackImages(admin, new Date())).rejects.toThrow("x");
    expect(log.updates).toEqual([]);
  });
  it("xoá tài khoản thì bỏ ảnh, tên và email", async () => {
    const { admin, log } = fake([{ images: ["a/1.jpg"] }, { images: [] }]);
    await anonymizeFeedback(admin, "u");
    expect(log.removed).toEqual(["a/1.jpg"]);
    expect(log.updates).toEqual([{ images: [], name: null, email: null }]);
  });
});
