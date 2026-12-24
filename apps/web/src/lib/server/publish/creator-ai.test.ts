import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { translateLines } from "./creator-ai";
import type { AiKey } from "./caption-ai";

const key = { provider: "openai", apiKey: "k", model: "m", baseUrl: null } as unknown as AiKey;
/** OpenAI giả: dịch bằng cách thêm "EN ", `drop` = các dòng bỏ sót ở lần gọi đầu. */
function fake(drop: number[], always = false) {
  let calls = 0;
  const f = (async (_u: unknown, init: RequestInit) => {
    const first = calls++ === 0 || always;
    const user = (JSON.parse(String(init.body)) as { messages: { content: string }[] }).messages.at(-1)!.content;
    const lines = (JSON.parse(user) as { lines: { i: number; t: string }[] }).lines.filter((l) => !(first && drop.includes(l.i))).map((l) => ({ i: l.i, t: `EN ${l.t}` }));
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ lines }) } }] }), { headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  return { f, calls: () => calls };
}

describe("dịch phụ đề", () => {
  it("chia lô, giữ đúng thứ tự, hỏi lại dòng bị sót", async () => {
    const src = Array.from({ length: 130 }, (_, i) => `d${i}`);
    const ai = fake([5]);
    expect(await translateLines(key, src, "en", { f: ai.f })).toEqual(src.map((t) => `EN ${t}`));
    expect(ai.calls()).toBe(4);
  });
  it("vẫn thiếu dòng thì báo lỗi, không trả bản lẫn hai thứ tiếng", async () => {
    await expect(translateLines(key, ["a", "b"], "en", { f: fake([1], true).f })).rejects.toThrow("thiếu vài dòng");
  });
});
