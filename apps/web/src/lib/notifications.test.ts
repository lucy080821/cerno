import { describe, expect, it } from "vitest";
import { AnnouncementInput, announcementState, autoNotices, isSafeLink, sortNotices } from "./notifications";

const input = { kind: "news", title: " Mới ", body: "Nội dung", audience: "all" };
const err = (patch: object) => {
  const r = AnnouncementInput.safeParse({ ...input, ...patch });
  return r.success ? null : r.error.issues[0]!.message;
};

describe("isSafeLink", () => {
  it("chỉ nhận trang trong Cerno và https", () => {
    for (const ok of ["/publish?tab=posts", "/", "https://cerno.cloud/x"]) expect(isSafeLink(ok)).toBe(true);
    for (const no of ["//evil.com", "/\\evil.com", "/\t/evil.com", "javascript:alert(1)", "http://a.vn", "https://", "publish"]) expect(isSafeLink(no)).toBe(false);
  });
});

describe("AnnouncementInput", () => {
  it("điền mặc định: gửi ngay, hết hạn sau 90 ngày, ô trống thành null", () => {
    const { row, emails } = AnnouncementInput.parse({ ...input, link: "", title_en: "" });
    expect(row).toMatchObject({ title: "Mới", link: null, title_en: null, target_provider: null });
    expect(Date.parse(row.expires_at) - Date.parse(row.publish_at)).toBe(90 * 86_400_000);
    expect(emails).toEqual([]);
  });
  it("từ chối dữ liệu sai", () => {
    expect(err({ title: "  " })).toBe("Nhập tiêu đề.");
    expect(err({ title_en: "New" })).toContain("tiếng Anh");
    expect(err({ link: "javascript:alert(1)" })).toContain("https://");
    expect(err({ audience: "provider", target_provider: "tiktok_shop" })).toBe("Chọn nền tảng.");
    expect(err({ audience: "users" })).toBe("Nhập ít nhất một email.");
    expect(err({ audience: "users", emails: "a@x.vn, sai" })).toContain("sai");
    expect(err({ publish_at: "2099-01-02T00:00:00.000Z", expires_at: "2099-01-01T00:00:00.000Z" })).toContain("hết hạn");
    expect(err({ expires_at: "2020-01-01T00:00:00.000Z", publish_at: "2019-01-01T00:00:00.000Z" })).toContain("hết hạn");
  });
  it("email chỉ dùng khi gửi người cụ thể, bỏ trùng", () => {
    expect(AnnouncementInput.parse({ ...input, audience: "users", emails: "A@x.vn; a@x.vn\nb@x.vn" }).emails).toEqual(["a@x.vn", "b@x.vn"]);
    expect(AnnouncementInput.parse({ ...input, emails: "a@x.vn" }).emails).toEqual([]);
  });
});

it("announcementState", () => {
  const at = (publish_at: string, expires_at: string, revoked_at: string | null = null) => announcementState({ publish_at, expires_at, revoked_at }, Date.parse("2026-12-23T00:00:00Z"));
  expect(at("2026-12-22T00:00:00Z", "2026-12-30T00:00:00Z")).toBe("live");
  expect(at("2026-12-24T00:00:00Z", "2026-12-30T00:00:00Z")).toBe("scheduled");
  expect(at("2026-12-01T00:00:00Z", "2026-12-23T00:00:00Z")).toBe("expired");
  expect(at("2026-12-22T00:00:00Z", "2026-12-30T00:00:00Z", "2026-12-22T01:00:00Z")).toBe("revoked");
});

describe("autoNotices", () => {
  const none = { failed: [], connections: [], storagePercent: 79, planUntil: null };
  it("không có gì thì rỗng", () => expect(autoNotices(none)).toEqual([]));
  it("đủ bốn loại, ngày theo giờ VN, việc đang diễn ra đứng đầu", () => {
    const list = sortNotices(
      autoNotices(
        {
          failed: [{ id: "p", platform: "facebook", title: "", last_error: "Lỗi", updated_at: "2026-12-20T00:00:00Z", social_videos: { title: "Video" } }],
          connections: [
            { id: "c", provider: "tiktok", account_name: "Kênh", status: "revoked", access_expires_at: null, updated_at: "2026-12-21T00:00:00Z" },
            { id: "l", provider: "linkedin", account_name: "Tôi", status: "active", access_expires_at: "2026-12-25T18:00:00Z", updated_at: "2026-10-21T00:00:00Z" },
          ],
          storagePercent: 96,
          planUntil: "2026-12-25T18:00:00Z",
        },
        new Date("2026-12-23T00:00:00Z"),
      ),
    );
    expect(list.map((i) => i.title)).toEqual(["Gói Trả phí hết hạn ngày 26/12/2026", "Thư viện đã dùng 96% dung lượng", "Kết nối LinkedIn hết hạn ngày 26/12/2026", "Kết nối TikTok đã ngắt", "Bài đăng Facebook bị lỗi"]);
    expect(list[1]!.key).toBe("storage:95:2026-12");
    expect(list[4]!.subject).toBe("Video");
  });
});
