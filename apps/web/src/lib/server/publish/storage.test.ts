import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { STORAGE_PART_BYTES } from "@/lib/publish/parts";
import { removeObjects, storedReader, storedSize } from "./storage";

/** Video giả 3 phần: byte thứ i có giá trị i % 251. */
const P = STORAGE_PART_BYTES;
const SIZE = 2 * P + 1000;
const byteAt = (i: number) => i % 251;
const stored = "ws/vid.mp4#p3";

function fakeAdmin(listing?: { name: string; metadata: { size: number } }[]) {
  const removed: string[][] = [];
  const bucket = {
    createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://s/${path}` }, error: null }),
    list: async () => ({ data: listing ?? [], error: null }),
    remove: async (paths: string[]) => {
      removed.push(paths);
      return { error: null };
    },
  };
  return { admin: { storage: { from: () => bucket } } as never, removed };
}

function mockStorageFetch() {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: { headers: Record<string, string> }) => {
    const idx = Number(/part(\d{3})$/.exec(url)?.[1]);
    const m = /bytes=(\d+)-(\d+)/.exec(init.headers.range)!;
    const a = Number(m[1]);
    const b = Number(m[2]) + 1;
    calls.push(`${idx}:${a}-${b}`);
    const out = new Uint8Array(b - a);
    for (let k = 0; k < out.length; k++) out[k] = byteAt(idx * P + a + k);
    return new Response(out, { status: 206 });
  });
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("video nhiều phần trên Storage", () => {
  it("đọc một khoảng byte vắt qua hai phần, đúng nội dung", async () => {
    const calls = mockStorageFetch();
    const r = storedReader(fakeAdmin().admin, stored, SIZE);
    const buf = await r.read(P - 10, P + 10);
    expect(calls).toEqual([`0:${P - 10}-${P}`, "1:0-10"]);
    expect(Array.from(buf)).toEqual(Array.from({ length: 20 }, (_, k) => byteAt(P - 10 + k)));
  });
  it("luồng (proxy phát video) ghép đúng các phần tới cuối file", async () => {
    mockStorageFetch();
    const r = storedReader(fakeAdmin().admin, stored, SIZE);
    const res = new Response(r.stream(2 * P - 5, SIZE, new AbortController().signal));
    const buf = new Uint8Array(await res.arrayBuffer());
    expect(buf.length).toBe(1005);
    expect(buf[0]).toBe(byteAt(2 * P - 5));
    expect(buf[1004]).toBe(byteAt(SIZE - 1));
  });
  it("tổng dung lượng chỉ hợp lệ khi các phần đúng quy ước", async () => {
    const ok = [
      { name: "vid.mp4.part000", metadata: { size: P } },
      { name: "vid.mp4.part001", metadata: { size: P } },
      { name: "vid.mp4.part002", metadata: { size: 1000 } },
    ];
    expect(await storedSize(fakeAdmin(ok).admin, stored)).toBe(SIZE);
    expect(await storedSize(fakeAdmin(ok.slice(0, 2)).admin, stored)).toBeNull();
    expect(await storedSize(fakeAdmin([{ ...ok[0]!, metadata: { size: 5 } }, ok[1]!, ok[2]!]).admin, stored)).toBeNull();
  });
  it("xoá mở thành mọi phần", async () => {
    const f = fakeAdmin();
    await removeObjects(f.admin, [stored, "ws/vid.jpg", null]);
    expect(f.removed).toEqual([["ws/vid.mp4.part000", "ws/vid.mp4.part001", "ws/vid.mp4.part002", "ws/vid.jpg"]]);
  });
});
