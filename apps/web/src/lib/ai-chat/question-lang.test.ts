import { describe, expect, it } from "vitest";
import { tr } from "@/lib/i18n";
import { MEDIA_COPY } from "@/lib/verticals/ai";
import { questionLang } from "./question-lang";

describe("ngôn ngữ trả lời theo câu hỏi", () => {
  it("câu gợi ý: có bản tiếng Anh và được nhận đúng ngôn ngữ, bất kể giao diện", () => {
    for (const q of MEDIA_COPY.suggestions) {
      expect(questionLang(q, "en")).toBe("vi");
      expect(tr(q, "en")).not.toBe(q);
      expect(questionLang(tr(q, "en"), "en")).toBe("en");
    }
    expect(questionLang("Which posts do I have scheduled this week?", "vi")).toBe("en");
  });
  it("không đoán được thì theo giao diện", () => {
    expect(questionLang("TikTok?", "en")).toBe("en");
    expect(questionLang("bai nao dang loi", "vi")).toBe("vi");
  });
});
