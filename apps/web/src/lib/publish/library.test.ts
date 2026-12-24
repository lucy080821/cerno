import { describe, expect, it } from "vitest";
import { aspectLabel, fold, groupLibrary, hasWorking, postsKey, matchesFilter, onPlatform, paletteOf, previewRatio, printSize, publishedCount, sortVideos, cleanTagColors, tagColor, TAG_COLORS, tagCounts, timeAgo, videoKind, videoState } from "./library";
import type { VideoItem } from "./types";

const vid = (id: string, tags: string[] = [], posts: VideoItem["posts"] = [], extra: Partial<VideoItem> = {}): VideoItem => ({
  id,
  kind: "video",
  title: id,
  note: "",
  tags,
  status: "ready",
  sizeBytes: null,
  durationSec: null,
  width: null,
  height: null,
  thumbnailUrl: null,
  createdAt: "2026-12-01T00:00:00Z",
  analysisStatus: "none",
  posts,
  ...extra,
});

describe("videoState", () => {
  it("ưu tiên lỗi > đang đăng > có lịch > đã đăng > nháp", () => {
    expect(videoState(vid("a", [], [{ platform: "facebook", status: "published" }, { platform: "tiktok", status: "failed" }]))).toBe("failed");
    expect(videoState(vid("a", [], [{ platform: "facebook", status: "scheduled" }, { platform: "tiktok", status: "processing" }]))).toBe("working");
    expect(videoState(vid("a", [], [{ platform: "facebook", status: "published" }, { platform: "tiktok", status: "scheduled" }]))).toBe("scheduled");
    expect(videoState(vid("a", [], [{ platform: "youtube", status: "published" }]))).toBe("published");
    expect(videoState(vid("a", [], [{ platform: "youtube", status: "draft" }]))).toBe("draft");
    expect(videoState(vid("a"))).toBe("none");
    expect(videoState(vid("a", [], [], { status: "uploading" }))).toBe("uploading");
  });
  it("đếm số nền tảng đã đăng", () => {
    expect(publishedCount(vid("a", [], [{ platform: "youtube", status: "published" }, { platform: "facebook", status: "published" }]))).toBe(2);
  });
});

describe("matchesFilter", () => {
  it("chưa đăng gồm video không có bài hoặc chỉ nháp/huỷ", () => {
    expect(matchesFilter(vid("a"), "unposted")).toBe(true);
    expect(matchesFilter(vid("a", [], [{ platform: "youtube", status: "canceled" }]), "unposted")).toBe(true);
    expect(matchesFilter(vid("a", [], [{ platform: "youtube", status: "scheduled" }]), "unposted")).toBe(false);
    expect(matchesFilter(vid("a", [], [{ platform: "youtube", status: "scheduled" }]), "scheduled")).toBe(true);
    expect(matchesFilter(vid("a", [], [{ platform: "youtube", status: "failed" }]), "failed")).toBe(true);
    expect(matchesFilter(vid("a"), "all")).toBe(true);
  });
});

describe("fold", () => {
  it("bỏ dấu và chữ thường", () => {
    expect(fold("  Mở Hộp Đèn Bàn ")).toBe("mo hop den ban");
  });
});

describe("groupLibrary", () => {
  it("gom video cùng thẻ đầu thành chồng ở vị trí video mới nhất", () => {
    const list = [vid("1", ["sale"]), vid("2"), vid("3", ["sale", "x"]), vid("4", ["solo"])];
    const g = groupLibrary(list);
    expect(g.map((x) => (x.kind === "stack" ? `stack:${x.tag}:${x.videos.length}` : x.video.id))).toEqual(["stack:sale:2", "2", "4"]);
  });
  it("thẻ chỉ có một video thì đứng riêng", () => {
    expect(groupLibrary([vid("1", ["a"]), vid("2", ["b"])]).every((x) => x.kind === "video")).toBe(true);
  });
});

describe("printSize / aspectLabel", () => {
  it("giữ tỉ lệ thật, mặc định 9:16", () => {
    expect(printSize(1080, 1920, 160)).toEqual({ w: 90, h: 160 });
    expect(printSize(1920, 1080, 160)).toEqual({ w: 160, h: 90 });
    expect(printSize(null, null, 160)).toEqual({ w: 90, h: 160 });
    expect(printSize(100, 1000, 100).w).toBe(40);
  });
  it("nhận tỉ lệ thường gặp", () => {
    expect(aspectLabel(1080, 1920)).toBe("9:16");
    expect(aspectLabel(1080, 1080)).toBe("1:1");
    expect(aspectLabel(1080, 1350)).toBe("4:5");
    expect(aspectLabel(1000, 1700)).toBeNull();
    expect(aspectLabel(null, 10)).toBeNull();
  });
});

describe("paletteOf", () => {
  it("lấy màu nhiều nhất, bỏ màu trùng và điểm trong suốt, xếp tối → sáng", () => {
    const px: number[] = [];
    const push = (r: number, g: number, b: number, a: number, n: number) => {
      for (let i = 0; i < n; i++) px.push(r, g, b, a);
    };
    push(250, 250, 250, 255, 10);
    push(10, 10, 10, 255, 6);
    push(12, 12, 12, 255, 5);
    push(200, 0, 0, 0, 50);
    const p = paletteOf(px);
    expect(p).toEqual(["#0b0b0b", "#fafafa"]);
  });
});

describe("timeAgo / tagCounts / sortVideos / onPlatform", () => {
  const now = Date.parse("2026-12-08T12:00:00Z");
  it("thời gian tương đối", () => {
    expect(timeAgo("2026-12-08T11:59:40Z", now)).toBe("Vừa xong");
    expect(timeAgo("2026-12-08T11:15:00Z", now)).toBe("45 phút trước");
    expect(timeAgo("2026-12-08T07:00:00Z", now)).toBe("5 giờ trước");
    expect(timeAgo("2026-12-06T12:00:00Z", now)).toBe("2 ngày trước");
    expect(timeAgo("2026-09-01T12:00:00Z", now)).toBe("3 tháng trước");
    expect(timeAgo("2024-11-01T12:00:00Z", now)).toBe("2 năm trước");
    expect(timeAgo("x", now)).toBe("");
  });
  it("đếm thẻ, nhiều trước", () => {
    expect(tagCounts([vid("1", ["b", "a"]), vid("2", ["a"]), vid("3", ["a", "a"])])).toEqual([{ tag: "a", count: 3 }, { tag: "b", count: 1 }]);
  });
  it("sắp xếp và lọc nền tảng", () => {
    const a = vid("a", [], [{ platform: "tiktok", status: "canceled" }], { createdAt: "2026-12-01T00:00:00Z", sizeBytes: 5 });
    const b = vid("b", [], [{ platform: "tiktok", status: "published" }], { createdAt: "2026-12-02T00:00:00Z", sizeBytes: 1 });
    expect(sortVideos([a, b], "new").map((x) => x.id)).toEqual(["b", "a"]);
    expect(sortVideos([b, a], "old").map((x) => x.id)).toEqual(["a", "b"]);
    expect(sortVideos([b, a], "size").map((x) => x.id)).toEqual(["a", "b"]);
    expect([a, b].filter((v) => onPlatform(v, "tiktok")).map((x) => x.id)).toEqual(["b"]);
    expect(onPlatform(a, "")).toBe(true);
    expect(tagColor("x")).toBe(tagColor("x"));
  });
});

describe("videoKind", () => {
  const k = (durationSec: number | null, width: number | null, height: number | null) => videoKind({ durationSec, width, height });
  it("dọc/vuông và ≤ 3 phút là short", () => {
    expect(k(42, 1080, 1920)).toBe("short");
    expect(k(180, 1080, 1080)).toBe("short");
    expect(k(null, 1080, 1920)).toBe("short");
    expect(k(30, null, null)).toBe("short");
  });
  it("quá 3 phút hoặc khung ngang là video dài", () => {
    expect(k(181, 1080, 1920)).toBe("long");
    expect(k(30, 1920, 1080)).toBe("long");
    expect(k(null, 1920, 1080)).toBe("long");
  });
});

describe("previewRatio", () => {
  it("theo kích thước thật, kẹp trong 9:16 … 16:9, mặc định dọc", () => {
    expect(previewRatio(1920, 1080)).toBeCloseTo(16 / 9);
    expect(previewRatio(1080, 1920)).toBeCloseTo(9 / 16);
    expect(previewRatio(1080, 1080)).toBe(1);
    expect(previewRatio(3000, 1000)).toBeCloseTo(16 / 9);
    expect(previewRatio(500, 2000)).toBeCloseTo(9 / 16);
    expect(previewRatio(null, null)).toBeCloseTo(9 / 16);
    expect(previewRatio(0, 1080)).toBeCloseTo(9 / 16);
  });
});

describe("màu thẻ", () => {
  it("màu đã chọn thắng màu mặc định", () => {
    expect(tagColor("Documentary", { Documentary: 9 })).toBe(TAG_COLORS[9]);
    expect(tagColor("Documentary", {})).toBe(tagColor("Documentary"));
    expect(tagColor("Documentary", { Documentary: 99 })).toBe(tagColor("Documentary"));
  });
  it("cleanTagColors bỏ giá trị sai", () => {
    expect({ ...cleanTagColors({ a: 1, b: -1, c: 1.5, d: "2", e: 99, ["x".repeat(41)]: 2 }) }).toEqual({ a: 1 });
    expect({ ...cleanTagColors({ a: "#ABCDEF", b: "red", c: "#12345" }) }).toEqual({ a: "#abcdef" });
    expect(tagColor("x", { x: "#123456" })).toBe("#123456");
    expect({ ...cleanTagColors(null) }).toEqual({});
    expect({ ...cleanTagColors([1, 2]) }).toEqual({});
  });
});

import { applyOrder, moveBefore } from "./library";
describe("sắp xếp thủ công", () => {
  const it3 = [
    { id: "a", createdAt: "2026-01-01" },
    { id: "b", createdAt: "2026-01-02" },
    { id: "c", createdAt: "2026-01-03" },
  ];
  it("moveBefore đưa mục tới trước mục đích hoặc xuống cuối", () => {
    expect(moveBefore(["a", "b", "c"], "c", "a")).toEqual(["c", "a", "b"]);
    expect(moveBefore(["a", "b", "c"], "a", null)).toEqual(["b", "c", "a"]);
    expect(moveBefore(["a", "b", "c"], "b", "b")).toEqual(["a", "b", "c"]);
  });
  it("applyOrder theo danh sách, mục mới lên đầu", () => {
    expect(applyOrder(it3, ["b", "a"]).map((x) => x.id)).toEqual(["c", "b", "a"]);
  });
});

import { groupByPeriod, splitThisMonth } from "./library";
describe("groupByPeriod", () => {
  it("gom theo tuần/tháng/năm giờ VN", () => {
    const a = { createdAt: "2026-12-14T20:00:00Z" }; // 15/12 03:00 VN (thứ Ba)
    const b = { createdAt: "2026-12-06T10:00:00Z" }; // CN 06/12
    expect(groupByPeriod([a, b], "week").map((g) => g.label)).toEqual(["Tuần 14/12 – 20/12/2026", "Tuần 30/11 – 06/12/2026"]);
    expect(groupByPeriod([a, b], "month")).toHaveLength(1);
    expect(groupByPeriod([a, b], "year")[0].label).toBe("Năm 2026");
    expect(groupByPeriod([a, b], "")).toHaveLength(1);
  });
});

describe("splitThisMonth", () => {
  it("sang tháng theo giờ VN, không theo UTC", () => {
    const dec = { createdAt: "2026-12-31T16:59:00Z" }; // 23:59 ngày 31/12 VN
    const jan = { createdAt: "2026-12-31T17:00:00Z" }; // 00:00 ngày 01/01 VN
    expect(splitThisMonth([dec, jan], Date.parse("2026-12-31T16:59:30Z"))).toEqual({ current: [dec, jan], older: [] });
    expect(splitThisMonth([dec, jan], Date.parse("2026-12-31T17:00:30Z"))).toEqual({ current: [jan], older: [dec] });
  });
});

describe("hasWorking / postsKey", () => {
  const at = (status: VideoItem["posts"][number]["status"]) => [vid("a", [], [{ platform: "youtube", status }, { platform: "facebook", status: "failed" }]), vid("b")];
  it("còn bài đang đăng/xử lý thì phải hỏi lại, kể cả khi nền tảng khác đã lỗi", () => {
    expect(hasWorking(at("publishing"))).toBe(true);
    expect(hasWorking(at("processing"))).toBe(true);
    expect(hasWorking(at("scheduled"))).toBe(false);
  });
  it("đổi khi trạng thái đổi, không đổi vì thứ tự hay link ảnh bìa", () => {
    expect(postsKey(at("publishing"))).not.toBe(postsKey(at("scheduled")));
    expect(postsKey(at("scheduled").reverse().map((v) => ({ ...v, thumbnailUrl: "x" })))).toBe(postsKey(at("scheduled")));
  });
});
