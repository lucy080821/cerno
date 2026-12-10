import { describe, expect, it } from "vitest";
import { mergeCaptions, type Draft } from "./Composer";

const empty = (title = ""): Draft => ({ enabled: true, connectionId: null, title, caption: "", hashtags: "", options: { tags: [] }, consent: false, time: "" });
const drafts = (ytTitle = "") => ({ facebook: empty(), youtube: empty(ytTitle), tiktok: empty(), instagram: empty(), linkedin: empty() });
const draft = {
  hooks: ["Hook"],
  youtube: { title: "Tiêu đề AI", description: "Mô tả AI", tags: ["a", "b"] },
  tiktok: { caption: "TikTok AI" },
};

describe("mergeCaptions (soạn sẵn từ bản nháp AI)", () => {
  it("tiêu đề YouTube là tên file thì vẫn điền đủ tiêu đề + mô tả + tag", () => {
    const n = mergeCaptions(drafts("trong-am-short"), draft, () => true, true, "trong-am-short");
    expect(n.youtube.title).toBe("Tiêu đề AI");
    expect(n.youtube.caption).toBe("Mô tả AI");
    expect(n.youtube.options.tags).toEqual(["a", "b"]);
    expect(n.tiktok.caption).toBe("TikTok AI");
  });
  it("ô người dùng đã gõ được giữ, ô trống vẫn được điền", () => {
    const n = mergeCaptions(drafts("Tiêu đề tôi gõ"), draft, () => true, true, "trong-am-short");
    expect(n.youtube.title).toBe("Tiêu đề tôi gõ");
    expect(n.youtube.caption).toBe("Mô tả AI");
  });
  it("bấm AI viết caption (không chỉ ô trống) thì thay hết", () => {
    const d = drafts("Tiêu đề tôi gõ");
    d.youtube.caption = "cũ";
    const n = mergeCaptions(d, draft, () => true, false);
    expect(n.youtube.title).toBe("Tiêu đề AI");
    expect(n.youtube.caption).toBe("Mô tả AI");
  });
  it("nền tảng đã có bài thì không đụng", () => {
    const n = mergeCaptions(drafts("x"), draft, (p) => p !== "youtube", true, "x");
    expect(n.youtube.caption).toBe("");
  });
});
