import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { checkStorageAlert, nextLevel } from "./storage-alert";

vi.mock("server-only", () => ({}));
const GB = 1024 ** 3;

/** DB giả: một dòng app_config và danh sách admin. */
function fakeDb(gb: number, value: string | null) {
  const st = { gb, value, roles: [] as string[] };
  const config = {
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: st.value === null ? null : { value: st.value }, error: null }) }) }),
    upsert: async (r: { value: string }) => { st.value ??= r.value; return { error: null }; },
    update: (r: { value: string }) => ({ eq: () => ({ eq: (_: string, from: string) => ({ select: async () => {
      if (st.value !== from) return { data: [], error: null };
      st.value = r.value;
      return { data: [{}], error: null };
    } }) }) }),
  };
  const admins = { select: () => ({ in: async (_: string, roles: string[]) => { st.roles = roles; return { data: [{ email: "a@x.vn" }, { email: "b@x.vn" }], error: null }; } }) };
  const db = { rpc: async () => ({ data: { infra: { bucket_bytes: st.gb * GB } }, error: null }), from: (t: string) => (t === "app_config" ? config : admins) };
  return { st, db: db as unknown as SupabaseClient };
}

describe("báo dung lượng", () => {
  it("mốc: lên thì báo, tụt hẳn 5 GB mới được báo lại", () => {
    expect([69.9, 70, 89, 90, 120].map((g) => nextLevel(g * GB, 0))).toEqual([0, 70, 70, 90, 90]);
    expect([64, 66, 90].map((g) => nextLevel(g * GB, 70))).toEqual([0, 70, 90]);
    expect([64, 84, 86].map((g) => nextLevel(g * GB, 90))).toEqual([0, 70, 90]);
  });

  it("mỗi mốc một thư, đúng ba vai trò", async () => {
    const { st, db } = fakeDb(50, null);
    const send = vi.fn(async (_: { to: string; subject: string }) => ({ ok: true }) as const);
    expect(await checkStorageAlert(db, send)).toBeNull();
    st.gb = 71;
    expect(await checkStorageAlert(db, send)).toBe(70);
    expect(await checkStorageAlert(db, send)).toBeNull();
    st.gb = 91;
    expect(await checkStorageAlert(db, send)).toBe(90);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0]![0].to).toBe("a@x.vn, b@x.vn");
    expect(send.mock.calls[1]![0].subject).toContain("90 GB");
    expect(st.roles).toEqual(["owner", "tech", "analyst"]);
  });

  it("gửi hỏng thì lượt sau gửi lại", async () => {
    const { st, db } = fakeDb(71, "0");
    const send = vi.fn().mockResolvedValueOnce({ ok: false, code: "send_failed" }).mockResolvedValueOnce({ ok: true });
    expect(await checkStorageAlert(db, send)).toBeNull();
    expect(st.value).toBe("0");
    expect(await checkStorageAlert(db, send)).toBe(70);
  });
});
