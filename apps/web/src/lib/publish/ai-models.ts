/**
 * Danh sách model người dùng được chọn khi gắn API key AI để viết caption (Claude và OpenAI). Chỉ chọn trong danh sách, không gõ tay,
 * để khỏi nhập sai mã. Máy chủ kiểm lại đúng danh sách này. Thêm model mới = thêm một dòng ở đây.
 */
export interface AiModelOption {
  id: string;
  label: string;
  /** Nhóm hiển thị. */
  group: "latest" | "older";
}

export const ANTHROPIC_MODELS: readonly AiModelOption[] = [
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5 (nhanh, rẻ nhất)", group: "latest" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 (cân bằng)", group: "latest" },
  { id: "claude-opus-5-5", label: "Claude Opus 5.5", group: "latest" },
  { id: "claude-fable-5-2", label: "Claude Fable 5.2 (mạnh nhất, đắt nhất)", group: "latest" },
  { id: "claude-haiku-4-5", label: "Claude Haiku 4.5", group: "older" },
  { id: "claude-sonnet-4-5", label: "Claude Sonnet 4.5", group: "older" },
  { id: "claude-opus-4-1", label: "Claude Opus 4.1", group: "older" },
];

export const OPENAI_MODELS: readonly AiModelOption[] = [
  { id: "gpt-4o-mini", label: "GPT-4o mini (nhanh, rẻ)", group: "latest" },
  { id: "gpt-4.1-nano", label: "GPT-4.1 nano", group: "latest" },
  { id: "gpt-4.1-mini", label: "GPT-4.1 mini", group: "latest" },
  { id: "gpt-4.1", label: "GPT-4.1", group: "latest" },
  { id: "gpt-5-nano", label: "GPT-5 nano", group: "latest" },
  { id: "gpt-5-mini", label: "GPT-5 mini", group: "latest" },
  { id: "gpt-5", label: "GPT-5", group: "latest" },
  { id: "o4-mini", label: "o4-mini (suy luận)", group: "older" },
  { id: "o3", label: "o3 (suy luận)", group: "older" },
  { id: "gpt-4o", label: "GPT-4o", group: "older" },
];

/** Model của nhà cung cấp có danh sách cố định; "openai_compatible" tự gõ (mỗi máy chủ một tên). */
export function modelsFor(provider: string): readonly AiModelOption[] | null {
  if (provider === "anthropic") return ANTHROPIC_MODELS;
  if (provider === "openai") return OPENAI_MODELS;
  return null;
}

export function isKnownModel(provider: string, model: string): boolean {
  const list = modelsFor(provider);
  return list === null || list.some((m) => m.id === model);
}

/** Model suy luận của OpenAI (o-series, gpt-5): không nhận `max_tokens` và `temperature` khác 1, dùng `max_completion_tokens`. */
export function isOpenAiReasoning(model: string): boolean {
  return /^(o\d|gpt-5)/.test(model);
}
