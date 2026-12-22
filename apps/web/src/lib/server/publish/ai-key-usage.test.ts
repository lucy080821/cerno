import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/crypto", () => ({ decrypt: (s: string) => s }));
const rpc = vi.fn(async () => ({ error: null }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc }) }));
import { loadAiKey } from "./caption-ai";

const adminWith = (row: object) => {
  const q: Record<string, unknown> = { maybeSingle: async () => ({ data: row }) };
  for (const m of ["from", "select", "eq", "neq", "order", "limit"]) q[m] = () => q;
  return q as never;
};

it("key Claude riêng: ghi vào bảng riêng theo model, không đụng hạn mức của Cerno; key OpenAI không ghi", async () => {
  const key = await loadAiKey(adminWith({ provider: "anthropic", model: "claude-opus-5-5", key_enc: "k" }), "u1", "w1");
  key!.onUsage!({ input_tokens: 1000, output_tokens: 100 });
  expect(rpc.mock.calls).toEqual([["ai_own_usage_record", { p_user: "u1", p_model: "claude-opus-5-5", p_input: 1000, p_output: 100, p_cost_micro: 6000 }]]);
  expect((await loadAiKey(adminWith({ provider: "openai", model: "gpt-5", key_enc: "k" }), "u1", "w1"))!.onUsage).toBeUndefined();
});
