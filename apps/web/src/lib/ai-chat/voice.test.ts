import { describe, expect, it } from "vitest";
import { joinTranscript, mapVoiceError, voiceLang } from "./voice";

describe("voice", () => {
  it("ghép chữ nói vào chữ đã gõ", () => {
    expect(joinTranscript("", "  doanh thu  hôm nay ")).toBe("doanh thu hôm nay");
    expect(joinTranscript("Cho tôi", "doanh thu")).toBe("Cho tôi doanh thu");
    expect(joinTranscript("Cho tôi ", "doanh thu")).toBe("Cho tôi doanh thu");
    expect(joinTranscript("Cho tôi", "   ")).toBe("Cho tôi");
  });
  it("chọn ngôn ngữ nhận dạng theo giao diện", () => {
    expect(voiceLang("vi")).toBe("vi-VN");
    expect(voiceLang("en")).toBe("en-US");
  });
  it("đổi mã lỗi", () => {
    expect(mapVoiceError("not-allowed")).toBe("denied");
    expect(mapVoiceError("service-not-allowed")).toBe("denied");
    expect(mapVoiceError("audio-capture")).toBe("no-mic");
    expect(mapVoiceError("network")).toBe("network");
    expect(mapVoiceError("no-speech")).toBeNull();
    expect(mapVoiceError("aborted")).toBeNull();
    expect(mapVoiceError("xyz")).toBe("other");
  });
});
