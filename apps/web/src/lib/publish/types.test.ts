import { describe, expect, it } from "vitest";
import { PostDraft, composeCaption, isoToVnLocal, readinessErrors, vnDay, vnLocalToIso } from "./types";

describe("giờ Việt Nam", () => {
  it("đổi qua lại giữa ô datetime-local (giờ VN) và ISO UTC", () => {
    expect(vnLocalToIso("2026-12-08T09:30")).toBe("2026-12-08T02:30:00.000Z");
    expect(isoToVnLocal("2026-12-08T02:30:00.000Z")).toBe("2026-12-08T09:30");
    expect(vnDay("2026-12-07T18:00:00Z")).toBe("2026-12-08");
    expect(vnLocalToIso("hôm nay")).toBeNull();
  });
});

describe("composeCaption", () => {
  it("giữ nguyên xuống dòng và dòng trống", () => {
    expect(composeCaption("Dòng 1\nDòng 2\n\nĐoạn mới\n\n\nĐoạn nữa", [])).toBe("Dòng 1\nDòng 2\n\nĐoạn mới\n\n\nĐoạn nữa");
    expect(composeCaption("A\r\n\r\nB", ["x"])).toBe("A\n\nB\n\n#x");
  });
  it("thêm hashtag còn thiếu, không lặp hashtag đã có trong caption", () => {
    expect(composeCaption("Áo đẹp #review", ["review", "#thoitrang"])).toBe("Áo đẹp #review\n\n#thoitrang");
    expect(composeCaption("", ["a"])).toBe("#a");
  });
});

describe("readinessErrors", () => {
  const base = { connectionId: "11111111-1111-1111-1111-111111111111", title: "", options: {}, consent: false };
  it("Facebook chỉ cần tài khoản", () => {
    expect(readinessErrors({ ...base, platform: "facebook" })).toEqual([]);
    expect(readinessErrors({ ...base, platform: "facebook", connectionId: null })).toHaveLength(1);
  });
  it("YouTube cần tiêu đề", () => {
    expect(readinessErrors({ ...base, platform: "youtube" })).toContain("YouTube cần tiêu đề");
  });
  it("TikTok: phải tự chọn quyền xem, phải đồng ý, nội dung thương hiệu không được để riêng tư", () => {
    expect(readinessErrors({ ...base, platform: "tiktok" })).toEqual(["Chọn ai được xem video trên TikTok", "Cần đồng ý gửi nội dung lên TikTok"]);
    expect(readinessErrors({ ...base, platform: "tiktok", consent: true, options: { privacy_level: "SELF_ONLY" } })).toEqual([]);
    expect(readinessErrors({ ...base, platform: "tiktok", consent: true, options: { privacy_level: "SELF_ONLY", brand_content_toggle: true } })).toHaveLength(1);
  });
});

describe("PostDraft", () => {
  it("bỏ dấu # và khoảng trắng trong hashtag, chặn tuỳ chọn sai", () => {
    const d = PostDraft.parse({ platform: "facebook", connectionId: null, hashtags: ["#ao thun"], scheduledAt: null });
    expect(d.hashtags).toEqual(["aothun"]);
    expect(PostDraft.safeParse({ platform: "youtube", connectionId: null, options: { privacy: "all" }, scheduledAt: null }).success).toBe(false);
  });
});
