import { beforeEach, describe, expect, it, vi } from "vitest";

const removeObjects = vi.fn(async () => undefined);
const deleted: string[] = [];
let row: Record<string, unknown>;
let room: { code: "plan_limit"; message: string } | null = null;

vi.mock("@/lib/server/publish/http", async () => {
  const { NextResponse } = await import("next/server");
  return {
    guard: async () => ({ workspaceId: "w1", user: { id: "u" } }),
    readJson: async () => ({}),
    jsonError: (message: string, status: number, extra?: Record<string, unknown>) => NextResponse.json({ error: message, ...extra }, { status }),
  };
});
vi.mock("@/lib/server/publish/quota", () => ({ checkStorageRoom: async () => room }));
vi.mock("@/lib/server/publish/storage", () => ({
  headBytes: async () => null,
  objectSize: async () => 100,
  storedSize: async () => 100,
  removeObjects,
  thumbPath: (w: string, id: string) => `${w}/${id}.thumb.jpg`,
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => {
      const q: Record<string, unknown> = {};
      q.select = () => q;
      q.eq = () => q;
      q.maybeSingle = async () => ({ data: row, error: null });
      q.delete = () => ({ eq: async (_: string, id: string) => (deleted.push(id), { error: null }) });
      q.update = () => ({ eq: async () => ({ error: null }) });
      return q;
    },
  }),
}));

const { POST } = await import("./route");
const call = () => POST(new Request("http://x/api", { method: "POST", body: "{}" }), { params: Promise.resolve({ id: "v1" }) });

beforeEach(() => {
  removeObjects.mockClear();
  deleted.length = 0;
  room = null;
  row = { id: "v1", storage_path: "w1/v1.mp4", status: "uploading", kind: "video" };
});

describe("complete: hạn mức theo dung lượng thật", () => {
  it("vượt hạn mức gói thì xoá file + dòng và trả 403 plan_limit", async () => {
    room = { code: "plan_limit", message: "Hết dung lượng" };
    const res = await call();
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "plan_limit" });
    expect(removeObjects).toHaveBeenCalledWith(expect.anything(), ["w1/v1.mp4", "w1/v1.thumb.jpg"]);
    expect(deleted).toEqual(["v1"]);
  });
  it("còn chỗ thì cho qua", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(deleted).toEqual([]);
  });
  it("mục đã ready (gọi complete lần hai) không bị tính hạn mức lần nữa", async () => {
    room = { code: "plan_limit", message: "Hết dung lượng" };
    row = { ...row, status: "ready" };
    expect((await call()).status).toBe(200);
    expect(deleted).toEqual([]);
  });
});
