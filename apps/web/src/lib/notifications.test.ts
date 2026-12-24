import { describe, expect, it } from "vitest";
import { AnnouncementInput, announcementState, autoNotices, isSafeLink, sortNotices, type NoticeData, type PublishedPost } from "./notifications";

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
  const now = new Date("2026-12-23T00:00:00Z"); // thứ Tư; tuần trước = 14 đến 20/12
  const none: NoticeData = { failed: [], stuck: [], published: [], popular: [], analysisFailed: [], reviews: [], connections: [], storagePercent: 79, sttPercent: 79, planUntil: null, planExpired: null, payment: null, trialEnds: null, joinedAt: null };
  const run = (d: Partial<NoticeData>) => sortNotices(autoNotices({ ...none, ...d }, now).map((i) => ({ ...i, read: false })));
  const done = (id: string, published_at: string, p: Partial<PublishedPost> = {}): PublishedPost => ({ id, platform: "facebook", title: `Bài ${id}`, social_videos: null, published_at, remote_url: `https://fb.com/${id}`, notice: null, views: null, ...p });

  it("không có gì thì rỗng", () => expect(run({})).toEqual([]));
  it("việc cần xử lý: ngày theo giờ VN, việc đang diễn ra đứng đầu", () => {
    const list = run({
      failed: [{ id: "p", platform: "facebook", title: "", last_error: "Lỗi", updated_at: "2026-12-20T00:00:00Z", social_videos: { title: "Video" } }],
      connections: [
        { id: "c", provider: "tiktok", account_name: "Kênh", status: "revoked", access_expires_at: null, updated_at: "2026-12-21T00:00:00Z" },
        { id: "l", provider: "linkedin", account_name: "Tôi", status: "active", access_expires_at: "2026-12-25T18:00:00Z", updated_at: "2026-10-21T00:00:00Z" },
      ],
      storagePercent: 96,
      planUntil: "2026-12-25T18:00:00Z",
    });
    expect(list.map((i) => i.title)).toEqual(["Gói Trả phí hết hạn ngày 26/12/2026", "Thư viện đã dùng 96% dung lượng", "Kết nối LinkedIn hết hạn ngày 26/12/2026", "Kết nối TikTok đã ngắt", "Bài đăng Facebook bị lỗi"]);
    expect(list[1]!.key).toBe("storage:95:2026-12");
    expect(list[4]!.subject).toBe("Video");
  });
  it("khách duyệt bài: duyệt xong, không lên lịch được, yêu cầu sửa", () => {
    const r = { video_id: "v", comment: null, schedule_error: null, social_videos: { title: "Video", kind: "image" } };
    const list = run({ reviews: [
      { ...r, id: "1", status: "approved", decided_at: "2026-12-22T03:00:00Z" },
      { ...r, id: "2", status: "approved", schedule_error: "Giờ đăng đã qua, hãy chọn giờ khác.", decided_at: "2026-12-22T02:00:00Z" },
      { ...r, id: "3", status: "changes", comment: "Đổi giá", decided_at: "2026-12-22T01:00:00Z" },
    ] });
    expect(list.map((i) => [i.title, i.body, i.kind])).toEqual([["Khách đã duyệt bài", "", "info"], ["Khách đã duyệt nhưng chưa lên lịch được", "Giờ đăng đã qua, hãy chọn giờ khác.", "alert"], ["Khách yêu cầu sửa bài", "Đổi giá", "alert"]]);
    expect(list[0]!.link).toBe("/publish?tab=images&video=v");
  });
  it("gói, dùng thử, phút nghe, AI lỗi", () => {
    const list = run({
      planExpired: "2026-12-20T00:00:00Z", trialEnds: "2026-12-31", payment: { id: "x", paid_at: "2026-12-19T00:00:00Z", until: "2027-01-19T00:00:00Z" }, sttPercent: 100,
      analysisFailed: [{ id: "v", title: "Clip", kind: "image", analysis_error: "Hỏng", analysis_started_at: "2026-12-18T00:00:00Z" }],
    });
    expect(list.map((i) => i.key)).toEqual(["trial:2026-12-31", "stt:100:2026-12", "expired:2026-12-20T00:00:00Z", "paid:x", "ai:v:2026-12-18T00:00:00Z"]);
    expect(list[4]!.link).toBe("/publish?tab=images&video=v");
  });
  it("chào mừng chỉ dành cho tài khoản mới", () => {
    expect(run({ joinedAt: "2026-12-22T00:00:00Z" }).map((i) => [i.key, i.link])).toEqual([["welcome", "/publish?tour=1"]]);
    expect(run({ joinedAt: "2026-12-01T00:00:00Z" })).toEqual([]);
  });
  it("bài đã đăng gộp theo ngày VN, bài có lưu ý tách riêng, link lạ không dùng", () => {
    const list = run({ published: [done("a", "2026-12-22T18:00:00Z"), done("b", "2026-12-22T10:00:00Z"), done("c", "2026-12-22T09:00:00Z"), done("d", "2026-12-21T09:00:00Z", { notice: "Đang riêng tư" }), done("e", "2026-12-21T08:00:00Z", { remote_url: "javascript:1" })] });
    expect(list.map((i) => i.key)).toEqual(["published:2026-12-23:1", "published:2026-12-22:2", "notice:d:2026-12-21T09:00:00Z", "published:2026-12-21:1"]);
    expect(list[0]!.link).toBe("https://fb.com/a");
    expect(list[3]!.link).toBe("/publish?tab=posts");
  });
  it("tổng kết tuần trước: đúng ranh giới tuần VN, chưa có số liệu không tính là 0", () => {
    const at = { in1: "2026-12-13T17:00:00Z", in2: "2026-12-20T16:59:00Z", before: "2026-12-13T16:59:00Z" };
    const week = (list: ReturnType<typeof run>) => list.find((i) => i.key === "week:2026-12-14");
    expect(week(run({ published: [done("a", at.in1, { views: 1200 }), done("b", at.in2), done("c", at.before, { views: 9 })] }))!.body).toBe("Đã đăng 2 bài, 1.200 lượt xem. Nhiều lượt xem nhất: Bài a");
    expect(week(run({ published: [done("a", at.in1)] }))!.body).toBe("Đã đăng 1 bài. Chưa có số liệu lượt xem.");
    expect(week(run({ published: [done("c", at.before)] }))).toBeUndefined();
  });
  it("mốc lượt xem chỉ lấy mốc cao nhất", () => {
    expect(run({ popular: [done("a", "2026-12-01T00:00:00Z", { views: 12_500 })] }).map((i) => i.title)).toEqual(["Bài đăng Facebook đạt 10.000 lượt xem"]);
  });
});

it("sortNotices: chưa đọc lên trước", () => {
  const i = (at: string | null, read: boolean) => ({ at, read });
  expect(sortNotices([i(null, true), i("2026-12-01T00:00:00Z", false), i("2026-12-02T00:00:00Z", false)])).toEqual([i("2026-12-02T00:00:00Z", false), i("2026-12-01T00:00:00Z", false), i(null, true)]);
});
