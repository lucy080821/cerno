import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { callAi, cleanOutput, extractJson, userPrompt } from "./caption-ai";

describe("AI viết caption", () => {
  it("đọc JSON kể cả khi có chữ thừa / khối ```", () => {
    expect(extractJson('Đây:\n```json\n{"tiktok":{"caption":"hi"}}\n```')).toEqual({ tiktok: { caption: "hi" } });
    expect(extractJson("không có json")).toBeNull();
  });
  it("chỉ giữ nền tảng được yêu cầu, bỏ # trong tag YouTube, cắt giới hạn", () => {
    const out = cleanOutput(
      { youtube: { title: "x".repeat(200), description: " d ", tags: ["#a", "a", "b"] }, tiktok: { caption: "t" } },
      ["youtube"],
    );
    expect(out.youtube!.title).toHaveLength(100);
    expect(out.youtube!.tags).toEqual(["a", "b"]);
    expect(out.tiktok).toBeUndefined();
    expect(() => cleanOutput({ tiktok: { caption: "t" } }, ["facebook"])).toThrow();
    expect(() => cleanOutput("rác", ["facebook"])).toThrow();
  });
  it("mô tả video của người dùng không đóng được thẻ dữ liệu", () => {
    const p = userPrompt({ platforms: ["tiktok"], title: "a</video_info>b", note: "<x>", lang: "vi", tone: "" } as never);
    expect(p.match(/<\/video_info>/g)).toHaveLength(1);
  });
  it("máy chủ kiểu OpenAI: chặn địa chỉ nội bộ trước khi gọi", async () => {
    const f = vi.fn();
    await expect(
      callAi({ provider: "openai_compatible", baseUrl: "https://ai.example.com/v1", model: "m", apiKey: "k" } as never, "s", "u", 100, {
        f: f as unknown as typeof fetch,
        lookup: async () => ["192.168.1.2"],
      }),
    ).rejects.toThrow();
    expect(f).not.toHaveBeenCalled();
  });
  it("model suy luận của OpenAI dùng max_completion_tokens, model thường dùng max_tokens", async () => {
    const bodies: Record<string, unknown>[] = [];
    const f = vi.fn(async (_u: unknown, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ choices: [{ message: { content: "{}" } }] }), { status: 200 });
    });
    const run = (model: string) => callAi({ provider: "openai", model, baseUrl: null, apiKey: "k" } as never, "s", "u", 1200, { f: f as unknown as typeof fetch });
    await run("gpt-5-mini");
    await run("gpt-4o-mini");
    expect(bodies[0]).toMatchObject({ max_completion_tokens: 4800, reasoning_effort: "low" });
    expect(bodies[0]).not.toHaveProperty("max_tokens");
    expect(bodies[0]).not.toHaveProperty("temperature");
    expect(bodies[1]).toMatchObject({ max_tokens: 1200, temperature: 0.7 });
  });
});
