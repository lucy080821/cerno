import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { parseElevenLabs, parseOpenAi, SttError, testSttKey, transcribe } from "./stt";

const wav = new Blob([new Uint8Array(2000)], { type: "audio/wav" });
const reply = (status: number, body: unknown = {}) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe("parse kết quả nhận dạng", () => {
  it("ElevenLabs: chỉ giữ từ thật (bỏ spacing và audio_event), đổi mã ngôn ngữ vie → vi", () => {
    const t = parseElevenLabs({
      language_code: "vie",
      text: "Xin chào các bạn",
      words: [
        { text: "Xin", start: 0, end: 0.2, type: "word" },
        { text: " ", start: 0.2, end: 0.25, type: "spacing" },
        { text: "(cười)", start: 0.3, end: 0.5, type: "audio_event" },
        { text: "chào.", start: 0.5, end: 0.9, type: "word" },
      ],
    });
    expect(t.language).toBe("vi");
    expect(t.words.map((x) => x.t)).toEqual(["Xin", "chào."]);
    expect(t.segments).toHaveLength(1);
    expect(t.provider).toBe("elevenlabs");
  });
  it("OpenAI whisper: đọc word/start/end", () => {
    const t = parseOpenAi({ language: "english", text: "hello world", words: [{ word: "hello", start: 0, end: 0.4 }, { word: "world", start: 0.4, end: 0.8 }] });
    expect(t.words).toHaveLength(2);
    expect(t.text).toBe("hello world");
    expect(t.provider).toBe("openai");
  });
  it("kết quả rỗng/hỏng không ném lỗi", () => {
    expect(parseElevenLabs(null).words).toEqual([]);
    expect(parseOpenAi({}).text).toBe("");
  });
});

describe("transcribe", () => {
  it("ElevenLabs: gửi xi-api-key, model_id, mốc theo từ, mã ngôn ngữ khi không để tự nhận", async () => {
    const f = reply(200, { language_code: "vie", text: "a b c", words: [] });
    await transcribe({ provider: "elevenlabs", model: "scribe_v1", apiKey: "k" }, wav, "vi", { f: f as unknown as typeof fetch });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.elevenlabs.io/v1/speech-to-text");
    expect((init.headers as Record<string, string>)["xi-api-key"]).toBe("k");
    const form = init.body as FormData;
    expect(form.get("model_id")).toBe("scribe_v1");
    expect(form.get("timestamps_granularity")).toBe("word");
    expect(form.get("language_code")).toBe("vi");
    expect(form.get("diarize")).toBe("false");
  });
  it("OpenAI: whisper-1, verbose_json, không gửi language khi tự nhận diện", async () => {
    const f = reply(200, { text: "x", words: [] });
    await transcribe({ provider: "openai", model: "whisper-1", apiKey: "k" }, wav, "auto", { f: f as unknown as typeof fetch });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/audio/transcriptions");
    const form = init.body as FormData;
    expect(form.get("response_format")).toBe("verbose_json");
    expect(form.getAll("timestamp_granularities[]")).toEqual(["word", "segment"]);
    expect(form.has("language")).toBe(false);
  });
  it("401 → key sai (400), 429 → thử lại sau, lỗi mạng → 502", async () => {
    const key = { provider: "elevenlabs", model: "scribe_v1", apiKey: "k" } as const;
    await expect(transcribe(key, wav, "auto", { f: reply(401) as unknown as typeof fetch })).rejects.toMatchObject({ status: 400 });
    await expect(transcribe(key, wav, "auto", { f: reply(429) as unknown as typeof fetch })).rejects.toMatchObject({ status: 429 });
    const boom = vi.fn(async () => {
      throw new Error("net");
    });
    await expect(transcribe(key, wav, "auto", { f: boom as unknown as typeof fetch })).rejects.toBeInstanceOf(SttError);
  });
});

describe("testSttKey", () => {
  const key = { provider: "elevenlabs", model: "scribe_v1", apiKey: "k" } as const;
  it("key đúng dù nhà cung cấp chê âm thanh im lặng (422)", async () => {
    await expect(testSttKey(key, { f: reply(422) as unknown as typeof fetch })).resolves.toBeUndefined();
  });
  it("key sai (401) vẫn báo lỗi", async () => {
    await expect(testSttKey(key, { f: reply(401) as unknown as typeof fetch })).rejects.toMatchObject({ status: 400 });
  });
});
