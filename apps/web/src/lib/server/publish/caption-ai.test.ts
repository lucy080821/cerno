import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { callAi, cleanOutput, extractJson, normalizeAnthropicModel, userPrompt } from "./caption-ai";

describe("AI viết caption", () => {
  it("đổi tên hiển thị của Claude thành mã model, mã đúng thì giữ nguyên", () => {
    expect(normalizeAnthropicModel("Sonnet 5.5")).toBe("claude-sonnet-5-5");
    expect(normalizeAnthropicModel(" claude haiku 5.5 ")).toBe("claude-haiku-5-5");
    expect(normalizeAnthropicModel("claude-opus-5-5")).toBe("claude-opus-5-5");
    expect(normalizeAnthropicModel("gpt-4o-mini")).toBe("gpt-4o-mini");
  });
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
});
