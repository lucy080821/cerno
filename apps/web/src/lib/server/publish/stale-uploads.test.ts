import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const removeObjects = vi.fn(async () => undefined);
vi.mock("./storage", () => ({ removeObjects, thumbPath: (w: string, id: string) => `${w}/${id}.thumb.jpg` }));
const { purgeStaleUploads } = await import("./stale-uploads");

/** Client giả: select(...).eq.lt.limit trả `rows`; delete().in ghi lại các id bị xoá. */
function fakeAdmin(rows: unknown[] | null, error: unknown = null) {
  const deleted: string[][] = [];
  const filters: Record<string, unknown> = {};
  const q: Record<string, unknown> = {};
  q.select = () => q;
  q.eq = (k: string, v: unknown) => ((filters[k] = v), q);
  q.lt = (k: string, v: unknown) => ((filters[`lt:${k}`] = v), q);
  q.limit = async () => ({ data: rows, error });
  q.delete = () => ({ in: async (_: string, ids: string[]) => (deleted.push(ids), { error: null }) });
  return { admin: { from: () => q } as never, deleted, filters };
}

describe("dọn lượt tải bỏ dở", () => {
  it("xoá file (kể cả ảnh thu nhỏ) và dòng của mục uploading quá hạn", async () => {
    removeObjects.mockClear();
    const { admin, deleted, filters } = fakeAdmin([{ id: "v1", workspace_id: "w1", storage_path: "w1/v1.mp4#p2" }]);
    const now = new Date("2026-12-18T00:00:00Z");
    expect(await purgeStaleUploads(admin, now)).toBe(1);
    expect(filters.status).toBe("uploading");
    expect(filters["lt:created_at"]).toBe("2026-12-17T00:00:00.000Z");
    expect(removeObjects).toHaveBeenCalledWith(admin, ["w1/v1.mp4#p2", "w1/v1.thumb.jpg"]);
    expect(deleted).toEqual([["v1"]]);
  });
  it("không có mục quá hạn hoặc lỗi đọc thì không xoá gì", async () => {
    removeObjects.mockClear();
    expect(await purgeStaleUploads(fakeAdmin([]).admin, new Date())).toBe(0);
    expect(await purgeStaleUploads(fakeAdmin(null, { code: "x" }).admin, new Date())).toBe(0);
    expect(removeObjects).not.toHaveBeenCalled();
  });
});
