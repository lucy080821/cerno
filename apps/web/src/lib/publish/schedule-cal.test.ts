import { describe, expect, it } from "vitest";
import { monthCells, quickTimes, to12h } from "./schedule-cal";

describe("monthCells", () => {
  it("tháng 12/2026 bắt đầu thứ Ba: 1 ô trống đầu, 31 ngày", () => {
    const c = monthCells(2026, 11);
    expect(c.slice(0, 2)).toEqual([null, "2026-12-01"]);
    expect(c.filter(Boolean)).toHaveLength(31);
  });
  it("tháng bắt đầu Chủ nhật có 6 ô trống (tuần bắt đầu thứ Hai)", () => {
    expect(monthCells(2026, 1).filter((x) => x === null)).toHaveLength(6);
  });
});

describe("quickTimes", () => {
  const post = (videoId: string, vn: string, status: "published" | "scheduled" | "draft" | "canceled" = "published") => ({ videoId, status, scheduledAt: new Date(`${vn}:00+07:00`).toISOString(), publishedAt: null });
  const DEFAULTS = ["07:30", "12:00", "19:30", "21:00"];

  it("chưa có thói quen thì dùng giờ mặc định", () => {
    expect(quickTimes([])).toEqual({ times: DEFAULTS, learned: false });
    // Một video lên 3 nền tảng cùng giờ, nháp và bài huỷ không phải thói quen.
    const once = [post("a", "2026-12-01T15:00"), post("a", "2026-12-01T15:00"), post("a", "2026-12-01T15:00")];
    expect(quickTimes([...once, post("b", "2026-12-02T15:00", "draft"), post("c", "2026-12-03T15:00", "canceled")]).learned).toBe(false);
  });
  it("lấy giờ hay đăng, gộp giờ gần nhau, bù giờ mặc định không trùng", () => {
    const r = quickTimes([post("a", "2026-12-01T20:00"), post("b", "2026-12-02T20:01"), post("c", "2026-12-03T20:15"), post("d", "2026-12-04T09:10", "scheduled"), post("e", "2026-12-05T09:10")]);
    expect(r).toEqual({ times: ["07:30", "09:10", "12:00", "20:00"], learned: true });
  });
  it("tối đa 4 giờ, ưu tiên giờ đăng nhiều hơn", () => {
    const at = (h: string, n: number) => Array.from({ length: n }, (_, i) => post(`${h}${i}`, `2026-12-0${i + 1}T${h}:00`));
    expect(quickTimes([...at("06", 2), ...at("09", 3), ...at("14", 3), ...at("17", 4), ...at("22", 5)]).times).toEqual(["09:00", "14:00", "17:00", "22:00"]);
  });
  it("gộp qua nửa đêm", () => {
    expect(quickTimes([post("a", "2026-12-01T23:58"), post("b", "2026-12-03T00:10")]).times).toContain("00:00");
  });
});

it("to12h ghi AM/PM", () => {
  expect(["00:05", "07:30", "12:00", "19:30"].map(to12h)).toEqual(["12:05 AM", "07:30 AM", "12:00 PM", "07:30 PM"]);
});
