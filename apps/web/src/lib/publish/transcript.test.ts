import { describe, expect, it } from "vitest";
import { addGlossaryRule, applyGlossary, keepSuggestions, buildSegments, clipForPrompt, hasSpeech, parseTranscript, plainText, type TWord } from "./transcript";
import { downmix, encodeWav } from "./wav";

const w = (t: string, s: number, e: number): TWord => ({ t, s, e });

describe("buildSegments", () => {
  it("ngắt câu khi gặp dấu kết câu", () => {
    const seg = buildSegments([w("Xin", 0, 0.3), w("chào.", 0.3, 0.6), w("Hôm", 0.7, 1), w("nay", 1, 1.3)]);
    expect(seg.map((x) => x.t)).toEqual(["Xin chào.", "Hôm nay"]);
    expect(seg[0]).toMatchObject({ s: 0, e: 0.6 });
  });
  it("ngắt khi im lặng quá 0,9 giây", () => {
    const seg = buildSegments([w("một", 0, 0.4), w("hai", 2, 2.4)]);
    expect(seg).toHaveLength(2);
  });
  it("ngắt khi một câu quá dài (số từ hoặc thời gian)", () => {
    const many = Array.from({ length: 20 }, (_, i) => w(`t${i}`, i * 0.2, i * 0.2 + 0.15));
    expect(buildSegments(many).length).toBeGreaterThan(1);
    const slow = Array.from({ length: 6 }, (_, i) => w(`t${i}`, i * 1.5, i * 1.5 + 1.4));
    expect(buildSegments(slow).every((x) => x.e - x.s <= 8)).toBe(true);
  });
  it("không có từ thì không có câu", () => expect(buildSegments([])).toEqual([]));
});

describe("hasSpeech / plainText / clipForPrompt", () => {
  it("dưới 3 từ coi như không có tiếng nói", () => {
    expect(hasSpeech("")).toBe(false);
    expect(hasSpeech("ừ à")).toBe(false);
    expect(hasSpeech("sản phẩm này rất tốt")).toBe(true);
  });
  it("plainText ưu tiên text, không có thì ghép các câu", () => {
    expect(plainText({ text: " abc ", segments: [] })).toBe("abc");
    expect(plainText({ text: "", segments: [{ s: 0, e: 1, t: "x" }, { s: 1, e: 2, t: "y" }] })).toBe("x y");
  });
  it("cắt lời thoại dài nhưng giữ cả đầu lẫn cuối", () => {
    const long = `ĐẦU ${"a ".repeat(5000)}CUỐI`;
    const c = clipForPrompt(long, 1000);
    expect(c.length).toBeLessThan(1100);
    expect(c.startsWith("ĐẦU")).toBe(true);
    expect(c.endsWith("CUỐI")).toBe(true);
    expect(clipForPrompt("ngắn", 1000)).toBe("ngắn");
  });
});

describe("parseTranscript", () => {
  it("nhận bản đúng, bỏ bản hỏng", () => {
    const ok = { v: 1, provider: "elevenlabs", model: "scribe_v1", language: "vi", text: "x", segments: [{ s: 0, e: 1, t: "x" }], words: [{ s: 0, e: 1, t: "x" }] };
    expect(parseTranscript(ok)).not.toBeNull();
    expect(parseTranscript({ ...ok, v: 2 })).toBeNull();
    expect(parseTranscript({ ...ok, words: [{ s: "a", e: 1, t: "x" }] })).toBeNull();
    expect(parseTranscript(null)).toBeNull();
  });
});

describe("WAV", () => {
  it("đầu file đúng chuẩn PCM 16-bit mono 16 kHz", () => {
    const wav = encodeWav(new Float32Array(16000), 16000);
    const v = new DataView(wav.buffer);
    expect(String.fromCharCode(...wav.slice(0, 4))).toBe("RIFF");
    expect(String.fromCharCode(...wav.slice(8, 12))).toBe("WAVE");
    expect(v.getUint16(22, true)).toBe(1);
    expect(v.getUint32(24, true)).toBe(16000);
    expect(v.getUint16(34, true)).toBe(16);
    expect(wav.length).toBe(44 + 32000);
    expect(v.getUint32(40, true)).toBe(32000);
  });
  it("kẹp mẫu ngoài [-1,1] và trộn kênh bằng trung bình", () => {
    const wav = encodeWav(new Float32Array([2, -2, 0.5]), 16000);
    const v = new DataView(wav.buffer);
    expect(v.getInt16(44, true)).toBe(32767);
    expect(v.getInt16(46, true)).toBe(-32768);
    expect(Array.from(downmix([new Float32Array([1, 0]), new Float32Array([0, 1])]))).toEqual([0.5, 0.5]);
  });
});

describe("applyGlossary", () => {
  const tr = (words: TWord[]) => ({ v: 1 as const, provider: "elevenlabs" as const, model: "m", language: "vi", text: "", segments: buildSegments(words), words });
  it("sửa chữ gần đúng và giữ dấu câu", () => {
    const out = applyGlossary(tr([w("dùng", 0, 1), w("Kubernets,", 1, 2), w("nhé.", 2, 3)]), "Kubernetes");
    expect(out.text).toBe("dùng Kubernetes, nhé.");
  });
  it("dòng sai => đúng gộp nhiều từ thành một", () => {
    const out = applyGlossary(tr([w("chạy", 0, 1), w("post", 1, 2), w("gres", 2, 3), w("kiu", 3, 4), w("eo.", 4, 5)]), "post gres => PostgreSQL");
    expect(out.words.map((x) => x.t)).toEqual(["chạy", "PostgreSQL", "kiu", "eo."]);
    expect(out.words[1]).toMatchObject({ s: 1, e: 3 });
  });
  it("không đổi từ khác và trả lại nguyên bản khi không có gì để sửa", () => {
    const t = tr([w("xin", 0, 1), w("chào", 1, 2)]);
    expect(applyGlossary(t, "Kubernetes")).toBe(t);
    expect(applyGlossary(t, "")).toBe(t);
  });
});

describe("keepSuggestions / addGlossaryRule", () => {
  const text = "hôm nay mình chạy cu bơ nét trên cụm máy";
  it("chỉ giữ gợi ý có chữ sai thật trong lời thoại, bỏ trùng và gợi ý vô nghĩa", () => {
    const out = keepSuggestions(text, [
      { wrong: "cu bơ nét", right: "Kubernetes" },
      { wrong: "Cu Bơ Nét", right: "Kubernetes" },
      { wrong: "docker", right: "Docker" },
      { wrong: "cụm máy", right: "cụm máy" },
      { wrong: "a => b", right: "c" },
    ]);
    expect(out).toEqual([{ wrong: "cu bơ nét", right: "Kubernetes" }]);
  });
  it("thêm dòng vào từ điển một lần, không trùng", () => {
    const g = addGlossaryRule("PostgreSQL", "cu bơ nét", "Kubernetes");
    expect(g).toBe("PostgreSQL\ncu bơ nét => Kubernetes");
    expect(addGlossaryRule(g, "cu bơ nét", "Kubernetes")).toBe(g);
  });
});
