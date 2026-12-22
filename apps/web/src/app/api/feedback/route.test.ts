import { beforeEach, describe, expect, it, vi } from "vitest";

const sendMail = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: () => ({ insert: async () => ({ error: null }) }) }) }));
let n = 0;
vi.mock("@/lib/server/session-user", () => ({ requireUser: async () => ({ user: { id: `u${n++}`, email: "a@b.c" } }) }));
vi.mock("@/lib/server/profit", () => ({ membershipOf: async () => null }));
vi.mock("@/lib/server/mail", () => ({ sendMail }));

import { POST } from "./route";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
function send(images: Uint8Array<ArrayBuffer>[], data: unknown = { kind: "bug", message: "lỗi" }) {
  const form = new FormData();
  form.set("data", JSON.stringify(data));
  for (const i of images) form.append("image", new Blob([i]), "image.jpg");
  return POST(new Request("https://cerno.cloud/api/feedback", { method: "POST", body: form, headers: { origin: "https://cerno.cloud", host: "cerno.cloud" } }));
}

describe("POST /api/feedback kèm ảnh", () => {
  beforeEach(() => sendMail.mockReset().mockResolvedValue({ ok: true }));

  it("đính kèm 10 ảnh vào thư qua `files`, không qua `images` (kho công khai)", async () => {
    const r = await send(Array(10).fill(JPEG));
    expect(await r.json()).toEqual({ ok: true, imagesLost: false });
    expect(sendMail.mock.calls[0]![0].files).toHaveLength(10);
    expect(sendMail.mock.calls[0]![0].images).toBeUndefined();
  });
  it("từ chối ảnh thứ 11, file không phải JPEG và nội dung trống", async () => {
    expect((await send(Array(11).fill(JPEG))).status).toBe(400);
    expect((await send([new Uint8Array([60, 104, 116, 109, 108])])).status).toBe(400);
    expect((await send([], { kind: "bug", message: " " })).status).toBe(400);
    expect(sendMail).not.toHaveBeenCalled();
  });
  it("thư lỗi nhưng đã lưu chữ thì báo mất ảnh", async () => {
    sendMail.mockResolvedValue({ ok: false, code: "send_failed" });
    expect(await (await send([JPEG])).json()).toEqual({ ok: true, imagesLost: true });
    expect(await (await send([])).json()).toEqual({ ok: true, imagesLost: false });
  });
});
