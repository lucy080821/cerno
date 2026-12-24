import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const send = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { signInWithOtp: send } }) }));
import { POST } from "./route";

const call = (host: string) => POST(new NextRequest(`https://${host}/api/auth/otp`, { method: "POST", headers: { host }, body: JSON.stringify({ email: "la@example.com" }) }));
beforeEach(() => vi.stubEnv("NEXT_PUBLIC_ROOT_DOMAIN", "cerno.cloud"));

it("host admin không tạo tài khoản mới và không để lộ email nào chưa có tài khoản", async () => {
  send.mockResolvedValue({ error: { code: "otp_disabled", message: "Signups not allowed for otp" } });
  expect((await call("admin.cerno.cloud")).status).toBe(200);
  expect(send.mock.lastCall![0].options.shouldCreateUser).toBe(false);
  expect((await call("cerno.cloud")).status).toBe(502);
  expect(send.mock.lastCall![0].options.shouldCreateUser).toBe(true);
});
