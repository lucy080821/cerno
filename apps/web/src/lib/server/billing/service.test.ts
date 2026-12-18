import { describe, expect, it, vi } from "vitest";
import { sign } from "@/lib/billing/payos-core";

vi.mock("server-only", () => ({}));

const { handleWebhook } = await import("./service");
const { reminderMail } = await import("./reminder-mail");

const CFG = { clientId: "c", apiKey: "k", checksumKey: "checksum-test" };

/** Client giả: ghi lại lần gọi pay_order; `activate` quyết định đơn có được kích hoạt lần này không. */
function fakeAdmin(activate: boolean) {
  const rpc = vi.fn(async () => ({ data: activate ? "ws-1" : null, error: null }));
  return { admin: { rpc } as never, rpc };
}

function body(data: Record<string, unknown>, extra: Partial<{ success: boolean; code: string }> = {}) {
  return { code: "00", desc: "success", success: extra.success ?? true, data: { code: extra.code ?? "00", ...data }, signature: sign({ code: extra.code ?? "00", ...data }, CFG.checksumKey) };
}

describe("webhook PayOS", () => {
  it("chữ ký sai thì không ghi gì", async () => {
    const { admin, rpc } = fakeAdmin(true);
    const b = body({ orderCode: 111222333, amount: 199000, reference: "FT1" });
    (b.data as Record<string, unknown>).amount = 1;
    const r = await handleWebhook(admin, b, CFG);
    expect(r).toEqual({ ok: false, reason: "bad_signature" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("đơn thử 123 của PayOS: trả ok, không ghi", async () => {
    const { admin, rpc } = fakeAdmin(true);
    const r = await handleWebhook(admin, body({ orderCode: 123, amount: 1000, reference: "TEST" }), CFG);
    expect(r).toEqual({ ok: true, activated: false, ping: true });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("đã trả thành công thì gọi pay_order đúng số tiền và mã đơn", async () => {
    const { admin, rpc } = fakeAdmin(true);
    const r = await handleWebhook(admin, body({ orderCode: 111222333, amount: 199000, reference: "FT1" }), CFG);
    expect(r).toEqual({ ok: true, activated: true });
    expect(rpc).toHaveBeenCalledWith("pay_order", { p_order: 111222333, p_amount: 199000, p_ref: "FT1" });
  });

  it("gọi lại (đơn đã xử lý) thì ok nhưng activated = false", async () => {
    const { admin } = fakeAdmin(false);
    const r = await handleWebhook(admin, body({ orderCode: 111222333, amount: 199000, reference: "FT1" }), CFG);
    expect(r).toEqual({ ok: true, activated: false });
  });

  it("giao dịch không thành công thì không kích hoạt", async () => {
    const { admin, rpc } = fakeAdmin(true);
    const r = await handleWebhook(admin, body({ orderCode: 111222333, amount: 199000 }, { success: false, code: "01" }), CFG);
    expect(r).toEqual({ ok: true, activated: false });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("thiếu dữ liệu thì báo bad_body", async () => {
    const { admin } = fakeAdmin(true);
    expect(await handleWebhook(admin, { foo: 1 }, CFG)).toEqual({ ok: false, reason: "bad_body" });
    expect(await handleWebhook(admin, null, CFG)).toEqual({ ok: false, reason: "bad_body" });
  });
});

describe("email nhắc gia hạn", () => {
  it("có cả tiếng Việt và tiếng Anh, có ngày hết hạn và link nâng cấp", () => {
    const m = reminderMail("a@example.com", "15/01/2027", "https://cerno.cloud");
    expect(m.to).toBe("a@example.com");
    expect(m.text).toContain("15/01/2027");
    expect(m.text).toContain("ENGLISH VERSION");
    expect(m.text).toContain("https://cerno.cloud/upgrade");
    expect(m.html).toContain("English version");
  });
  it("có link thanh toán riêng thì email dùng link đó thay vì trang /upgrade", () => {
    const m = reminderMail("a@example.com", "15/01/2027", "https://cerno.cloud", "https://pay.example/abc");
    expect(m.text).toContain("https://pay.example/abc");
    expect(m.text).not.toContain("cerno.cloud/upgrade");
    expect(m.text).toContain("tự gia hạn");
  });
});
