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

describe("parseElevenLabs với phản hồi thật", () => {
  // Phản hồi thật của ElevenLabs Scribe cho một đoạn tiếng Việt (language_code=vi), đã bỏ các trường thừa.
  const real = {"language_code": "vie", "text": "Xin chào các bạn, hôm nay mình sẽ chia sẻ về mẹo bán hàng online giúp tăng doanh thu gấp đôi chỉ trong một tháng.", "words": [{"text": "Xin", "start": 0.1, "end": 0.2, "type": "word"}, {"text": " ", "start": 0.2, "end": 0.26, "type": "spacing"}, {"text": "chào", "start": 0.26, "end": 0.42, "type": "word"}, {"text": " ", "start": 0.42, "end": 0.46, "type": "spacing"}, {"text": "các", "start": 0.46, "end": 0.62, "type": "word"}, {"text": " ", "start": 0.62, "end": 0.68, "type": "spacing"}, {"text": "bạn,", "start": 0.68, "end": 0.88, "type": "word"}, {"text": " ", "start": 0.88, "end": 1.1, "type": "spacing"}, {"text": "hôm", "start": 1.1, "end": 1.22, "type": "word"}, {"text": " ", "start": 1.22, "end": 1.26, "type": "spacing"}, {"text": "nay", "start": 1.26, "end": 1.36, "type": "word"}, {"text": " ", "start": 1.36, "end": 1.38, "type": "spacing"}, {"text": "mình", "start": 1.4, "end": 1.5, "type": "word"}, {"text": " ", "start": 1.5, "end": 1.54, "type": "spacing"}, {"text": "sẽ", "start": 1.54, "end": 1.64, "type": "word"}, {"text": " ", "start": 1.64, "end": 1.66, "type": "spacing"}, {"text": "chia", "start": 1.66, "end": 1.78, "type": "word"}, {"text": " ", "start": 1.78, "end": 1.82, "type": "spacing"}, {"text": "sẻ", "start": 1.82, "end": 1.9, "type": "word"}, {"text": " ", "start": 1.9, "end": 1.94, "type": "spacing"}, {"text": "về", "start": 1.94, "end": 2.02, "type": "word"}, {"text": " ", "start": 2.02, "end": 2.08, "type": "spacing"}, {"text": "mẹo", "start": 2.08, "end": 2.24, "type": "word"}, {"text": " ", "start": 2.24, "end": 2.28, "type": "spacing"}, {"text": "bán", "start": 2.28, "end": 2.42, "type": "word"}, {"text": " ", "start": 2.42, "end": 2.48, "type": "spacing"}, {"text": "hàng", "start": 2.48, "end": 2.62, "type": "word"}, {"text": " ", "start": 2.62, "end": 2.66, "type": "spacing"}, {"text": "online", "start": 2.66, "end": 2.94, "type": "word"}, {"text": " ", "start": 2.94, "end": 2.98, "type": "spacing"}, {"text": "giúp", "start": 2.98, "end": 3.14, "type": "word"}, {"text": " ", "start": 3.14, "end": 3.18, "type": "spacing"}, {"text": "tăng", "start": 3.18, "end": 3.32, "type": "word"}, {"text": " ", "start": 3.32, "end": 3.36, "type": "spacing"}, {"text": "doanh", "start": 3.36, "end": 3.56, "type": "word"}, {"text": " ", "start": 3.56, "end": 3.6, "type": "spacing"}, {"text": "thu", "start": 3.6, "end": 3.68, "type": "word"}, {"text": " ", "start": 3.68, "end": 3.72, "type": "spacing"}, {"text": "gấp", "start": 3.72, "end": 3.86, "type": "word"}, {"text": " ", "start": 3.86, "end": 3.9, "type": "spacing"}, {"text": "đôi", "start": 3.9, "end": 4.04, "type": "word"}, {"text": " ", "start": 4.04, "end": 4.08, "type": "spacing"}, {"text": "chỉ", "start": 4.08, "end": 4.18, "type": "word"}, {"text": " ", "start": 4.18, "end": 4.2, "type": "spacing"}, {"text": "trong", "start": 4.2, "end": 4.38, "type": "word"}, {"text": " ", "start": 4.38, "end": 4.4, "type": "spacing"}, {"text": "một", "start": 4.42, "end": 4.54, "type": "word"}, {"text": " ", "start": 4.54, "end": 4.58, "type": "spacing"}, {"text": "tháng.", "start": 4.58, "end": 4.78, "type": "word"}]};
  it("giữ từ, bỏ khoảng trắng, đọc đúng mã ngôn ngữ", () => {
    const t = parseElevenLabs(real);
    expect(t.language).toBe("vi");
    expect(t.words.every((w) => w.t.trim() !== "")).toBe(true);
    expect(t.words[0].t).toBe("Xin");
    expect(t.segments.length).toBeGreaterThan(0);
    expect(t.text).toContain("mẹo bán hàng online");
  });
});
