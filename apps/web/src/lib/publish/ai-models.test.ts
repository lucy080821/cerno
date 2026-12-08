import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { ANTHROPIC_MODELS, OPENAI_MODELS, isKnownModel, isOpenAiReasoning, modelsFor } from "./ai-models";
import { DEFAULT_MODEL } from "@/lib/server/publish/caption-ai";

describe("danh sách model AI", () => {
  it("mỗi nhà cung cấp có danh sách, mã không trùng, model mặc định nằm trong danh sách", () => {
    for (const list of [ANTHROPIC_MODELS, OPENAI_MODELS]) {
      expect(new Set(list.map((m) => m.id)).size).toBe(list.length);
    }
    expect(isKnownModel("anthropic", DEFAULT_MODEL.anthropic)).toBe(true);
    expect(isKnownModel("openai", DEFAULT_MODEL.openai)).toBe(true);
  });
  it("chỉ nhận model trong danh sách, máy chủ tự host thì tự gõ", () => {
    expect(isKnownModel("anthropic", "Sonnet 5.5")).toBe(false);
    expect(isKnownModel("openai", "gpt-nope")).toBe(false);
    expect(isKnownModel("openai_compatible", "qwen2.5")).toBe(true);
    expect(modelsFor("openai_compatible")).toBeNull();
  });
  it("nhận ra model suy luận của OpenAI", () => {
    for (const m of ["o3", "o4-mini", "gpt-5", "gpt-5-nano"]) expect(isOpenAiReasoning(m)).toBe(true);
    for (const m of ["gpt-4o", "gpt-4.1", "gpt-4o-mini"]) expect(isOpenAiReasoning(m)).toBe(false);
  });
});
