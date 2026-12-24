import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/plan", () => ({ planForWorkspace: async () => "free" }));
import { claimRepurposeTrial } from "./quota";

let rows: string[] = [];
let broken = false;
const admin = {
  from: () => ({
    upsert: (r: { video_id: string }) => ({
      select: async () => {
        if (broken) return { data: null, error: { code: "42P01" } };
        const isNew = !rows.includes(r.video_id);
        if (isNew) rows.push(r.video_id);
        return { data: isNew ? [r] : [], error: null };
      },
    }),
    select: () => ({ eq: async () => ({ count: rows.length, error: null }) }),
    delete: () => ({ eq: () => ({ eq: async (_c: string, id: string) => void (rows = rows.filter((x) => x !== id)) }) }),
  }),
} as unknown as SupabaseClient;
const claim = (id: string) => claimRepurposeTrial(admin, "ws", id, "free");

describe("lượt tách Short thử", () => {
  beforeEach(() => { rows = []; broken = false; });
  it("cho đúng 2 video, video thứ ba bị chặn và không chiếm chỗ", async () => {
    expect(await claim("a")).toMatchObject({ left: 1 });
    expect(await claim("b")).toMatchObject({ left: 0 });
    expect(await claim("c")).toHaveProperty("violation");
    expect(rows).toEqual(["a", "b"]);
  });
  it("tách lại video đã dùng lượt thì không tốn thêm, và lỗi ở lần tách lại không trả lượt", async () => {
    await claim("a");
    await claim("b");
    const again = await claim("a");
    expect(again).toMatchObject({ left: 0 });
    if ("release" in again) await again.release();
    expect(rows).toEqual(["a", "b"]);
  });
  it("AI không ra kết quả thì trả lượt; thiếu bảng thì chặn", async () => {
    const r = await claim("a");
    if ("release" in r) await r.release();
    expect(rows).toEqual([]);
    broken = true;
    expect(await claim("a")).toHaveProperty("violation");
  });
});
