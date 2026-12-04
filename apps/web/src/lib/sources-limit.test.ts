import { describe, expect, it } from "vitest";
import { MAX_SOURCES_PER_WORKSPACE, PLAN_LIMITS } from "@/lib/limits";
import { maxSourcesFor, sourceLimitMessage } from "@/lib/sources-limit";
import type { SupabaseClient } from "@supabase/supabase-js";

const dbWithPlan = (plan: unknown) =>
  ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { plan } }) }) }) }) }) as unknown as SupabaseClient;

describe("hạn mức số nguồn theo gói", () => {
  it("gói miễn phí chỉ 5 nguồn, gói trả phí 30", () => {
    expect(MAX_SOURCES_PER_WORKSPACE).toBe(5);
    expect(PLAN_LIMITS.free.maxSources).toBe(5);
    expect(PLAN_LIMITS.paid.maxSources).toBe(30);
  });
  it("đọc gói của workspace, gói lạ hoặc lỗi thì tính như miễn phí", async () => {
    expect(await maxSourcesFor(dbWithPlan("paid"), "w")).toBe(30);
    expect(await maxSourcesFor(dbWithPlan("free"), "w")).toBe(5);
    expect(await maxSourcesFor(dbWithPlan("zzz"), "w")).toBe(5);
    const broken = { from: () => { throw new Error("x"); } } as unknown as SupabaseClient;
    expect(await maxSourcesFor(broken, "w")).toBe(5);
  });
  it("câu báo nêu đúng con số", () => {
    expect(sourceLimitMessage(5)).toContain("5 nguồn dữ liệu");
  });
});
