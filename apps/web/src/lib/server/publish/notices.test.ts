import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { runPublishNotices } = await import("./notices");

const post = (ws: string, id: string, title = "Video <1>") => ({ post_id: id, workspace_id: ws, owner_id: `o-${ws}`, platform: "facebook", title, account_name: "Page A", scheduled_at: "2026-12-22T12:30:00Z", reason: "Token hết hạn" });

function fake(rows: { failed?: unknown[]; expiring?: unknown[] }, settings: Record<string, unknown> = {}) {
  const released: { table: string; patch: unknown; ids: string[] }[] = [];
  const admin = {
    rpc: async (n: string) => ({ data: n === "claim_failed_post_notices" ? rows.failed ?? [] : rows.expiring ?? [], error: null }),
    from: (table: string) => ({
      select: () => ({ eq: (_c: string, ws: string) => ({ maybeSingle: async () => ({ data: settings[ws] ? { settings: settings[ws] } : null, error: null }) }) }),
      update: (patch: unknown) => ({ in: async (_c: string, ids: string[]) => void released.push({ table, patch, ids }) }),
    }),
    auth: { admin: { getUserById: async (id: string) => ({ data: { user: { email: `${id}@example.com` } } }) } },
  };
  return { admin: admin as never, released };
}

describe("email báo bài lỗi và kết nối sắp hết hạn", () => {
  it("gom các bài lỗi của một workspace vào một thư, gửi đúng chủ, thoát HTML", async () => {
    const { admin } = fake({ failed: [post("a", "1"), post("b", "2"), post("a", "3")] });
    const sendMail = vi.fn(async () => ({ ok: true }));
    expect(await runPublishNotices({ admin, sendMail, origin: "https://x.vn" })).toEqual({ sent: 2, failed: 0 });
    const m = (sendMail.mock.calls as unknown as [{ to: string; subject: string; html: string; text: string }][])[0]![0];
    expect(m.to).toBe("o-a@example.com");
    expect(m.subject).toContain("2 bài đăng bị lỗi");
    expect(m.html).toContain("Video &lt;1&gt;");
    expect(m.text).toContain("Token hết hạn");
    expect(m.text).toContain("https://x.vn/publish?tab=posts");
  });
  it("loại email đã tắt thì không gửi và không trả lại hàng đợi", async () => {
    const { admin, released } = fake({ failed: [post("a", "1")] }, { a: { mail: { failed: false } } });
    const sendMail = vi.fn(async () => ({ ok: true }));
    expect(await runPublishNotices({ admin, sendMail, origin: "" })).toEqual({ sent: 0, failed: 0 });
    expect(sendMail).not.toHaveBeenCalled();
    expect(released).toEqual([]);
  });
  it("gửi hỏng thì trả lại để lượt sau gửi", async () => {
    const { admin, released } = fake({ expiring: [{ connection_id: "c", workspace_id: "a", owner_id: "o", provider: "linkedin", account_name: "N", expires_at: "2026-12-29T00:00:00Z" }] });
    expect(await runPublishNotices({ admin, sendMail: async () => ({ ok: false }), origin: "" })).toEqual({ sent: 0, failed: 1 });
    expect(released).toEqual([{ table: "oauth_connections", patch: { expiry_notified_for: null }, ids: ["c"] }]);
  });
});
