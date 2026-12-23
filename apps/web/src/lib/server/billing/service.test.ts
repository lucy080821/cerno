import { describe, expect, it, vi } from "vitest";
import { sign } from "@/lib/billing/payos-core";

vi.mock("server-only", () => ({}));

vi.mock("./payos", () => ({
  payosConfig: async () => ({ clientId: "c", apiKey: "k", checksumKey: "k" }),
  PayosError: class extends Error {},
  createPaymentLink: vi.fn(async (_c: unknown, r: { orderCode: number }) => ({ checkoutUrl: `https://pay.example/${r.orderCode}` })),
}));
const { handleWebhook, runBillingJobs, sendThanks } = await import("./service");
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
    expect(r).toEqual({ ok: true, activated: true, paid: { workspaceId: "ws-1", orderCode: 111222333, amount: 199000 } });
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

describe("thư cảm ơn sau khi thanh toán", () => {
  const paid = { workspaceId: "w1", orderCode: 111222333, amount: 199000 };
  const admin = (email: string | null) => {
    const q: Record<string, unknown> = { maybeSingle: async () => ({ data: { owner_id: "u1", plan_until: "2027-01-22T18:00:00Z" } }) };
    q.select = q.eq = () => q;
    return { from: () => q, auth: { admin: { getUserById: async () => ({ data: { user: { email, user_metadata: { full_name: "Lan <b>" } } } }) } } } as never;
  };
  const send = (results: boolean[]) => vi.fn(async (_m: { to: string; text: string; html: string }) => ({ ok: results.shift() ?? false }));

  it("gửi chủ workspace, có tên, hạn mới theo giờ VN, số tiền, mã đơn", async () => {
    const sendMail = send([true]);
    expect(await sendThanks({ admin: admin("o@example.com"), paid, origin: "https://cerno.cloud", sendMail })).toBe(true);
    const m = sendMail.mock.calls[0]![0];
    expect(m.to).toBe("o@example.com");
    for (const s of ["Chào Lan", "23/01/2027", "199.000đ", "111222333", "ENGLISH VERSION"]) expect(m.text).toContain(s);
    expect(m.html).not.toContain("<b>");
  });
  it("gửi hỏng thì thử lại, tối đa 3 lần, không ném lỗi", async () => {
    const twice = send([false, true]);
    expect(await sendThanks({ admin: admin("o@example.com"), paid, origin: "x", sendMail: twice, retryMs: 0 })).toBe(true);
    expect(twice).toHaveBeenCalledTimes(2);
    const never = send([]);
    expect(await sendThanks({ admin: admin("o@example.com"), paid, origin: "x", sendMail: never, retryMs: 0 })).toBe(false);
    expect(never).toHaveBeenCalledTimes(3);
    expect(await sendThanks({ admin: admin(null), paid, origin: "x", sendMail: never, retryMs: 0 })).toBe(false);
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

/** DB giả cho runBillingJobs: workspaces sắp hết hạn, ghi lại đơn tạo mới, đơn bị huỷ và mốc đã nhắc. */
function billingAdmin(workspaces: Record<string, unknown>[]) {
  const orders: number[] = [];
  const cancelled: number[] = [];
  const reminded: unknown[] = [];
  const admin = {
    rpc: async () => ({ data: 0, error: null }),
    auth: { admin: { getUserById: async () => ({ data: { user: { email: "o@example.com" } } }) } },
    from: (table: string) => {
      if (table === "payments") {
        return {
          insert: async (row: { order_code: number }) => (orders.push(row.order_code), { error: null }),
          update: (patch: { status?: string; checkout_url?: string }) => ({
            eq: (_k: string, code: number) => ({
              eq: async () => (patch.status === "cancelled" && cancelled.push(code), { error: null }),
              then: (r: (v: unknown) => void) => r({ error: null }),
            }),
          }),
        };
      }
      const q: Record<string, unknown> = {};
      q.select = () => q;
      q.eq = () => q;
      q.gt = () => q;
      q.lte = async () => ({ data: workspaces, error: null });
      q.update = (patch: unknown) => ({ eq: async () => (reminded.push(patch), { error: null }) });
      return q;
    },
  };
  return { admin: admin as never, orders, cancelled, reminded };
}
const until = "2026-12-20T00:00:00.000Z";
const ws = (extra: Record<string, unknown> = {}) => ({ id: "w1", owner_id: "u1", name: "n", plan_until: until, plan_reminded_for: null, auto_renew: true, ...extra });

describe("việc định kỳ của gói (tự gia hạn)", () => {
  const now = new Date("2026-12-18T00:00:00Z");
  it("bật tự gia hạn: tạo đơn kỳ tiếp, gửi email có link đó, ghi mốc đã nhắc", async () => {
    const { admin, orders, reminded } = billingAdmin([ws()]);
    const sent: { text: string }[] = [];
    const r = await runBillingJobs({ admin, now, origin: "https://cerno.cloud", sendMail: async (m) => (sent.push(m), { ok: true }) });
    expect(r).toMatchObject({ reminded: 1, reminderFailed: 0 });
    expect(orders).toHaveLength(1);
    expect(sent[0]!.text).toContain(`https://pay.example/${orders[0]}`);
    expect(reminded).toEqual([{ plan_reminded_for: until }]);
  });
  it("tắt tự gia hạn: không tạo đơn, không gửi email", async () => {
    const { admin, orders } = billingAdmin([ws({ auto_renew: false })]);
    const send = vi.fn(async () => ({ ok: true }));
    const r = await runBillingJobs({ admin, now, origin: "https://cerno.cloud", sendMail: send });
    expect(r.reminded).toBe(0);
    expect(orders).toHaveLength(0);
    expect(send).not.toHaveBeenCalled();
  });
  it("đã nhắc kỳ này rồi thì không gửi lại", async () => {
    const { admin, orders } = billingAdmin([ws({ plan_reminded_for: until })]);
    const send = vi.fn(async () => ({ ok: true }));
    await runBillingJobs({ admin, now, origin: "https://cerno.cloud", sendMail: send });
    expect(send).not.toHaveBeenCalled();
    expect(orders).toHaveLength(0);
  });
  it("gửi email lỗi: huỷ đơn vừa tạo, không ghi mốc đã nhắc (lượt sau thử lại)", async () => {
    const { admin, orders, cancelled, reminded } = billingAdmin([ws()]);
    const r = await runBillingJobs({ admin, now, origin: "https://cerno.cloud", sendMail: async () => ({ ok: false }) });
    expect(r).toMatchObject({ reminded: 0, reminderFailed: 1 });
    expect(cancelled).toEqual(orders);
    expect(reminded).toEqual([]);
  });
});
