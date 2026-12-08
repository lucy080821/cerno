import { describe, expect, it, vi } from "vitest";
vi.mock("./api", () => ({ api: {}, ApiError: Error }));
import { calendarDays, layoutLanes } from "./CalendarView";

describe("calendarDays", () => {
  it("tuần bắt đầu thứ Hai", () => {
    expect(calendarDays("2026-12-09", "week")).toEqual(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
  });
  it("tháng: 6 tuần phủ ngày 1", () => {
    const d = calendarDays("2026-12-20", "month");
    expect(d).toHaveLength(42);
    expect(d[0]).toBe("2026-11-30");
    expect(d).toContain("2026-12-31");
  });
});

describe("layoutLanes", () => {
  it("bài cách xa nhau thì mỗi bài một làn đầy chiều ngang", () => {
    expect(layoutLanes([0, 100, 300], 54)).toEqual([
      { lane: 0, lanes: 1 },
      { lane: 0, lanes: 1 },
      { lane: 0, lanes: 1 },
    ]);
  });
  it("bài chồng nhau chia đều chiều ngang", () => {
    expect(layoutLanes([0, 20, 40], 54)).toEqual([
      { lane: 0, lanes: 3 },
      { lane: 1, lanes: 3 },
      { lane: 2, lanes: 3 },
    ]);
  });
  it("dùng lại làn đã trống trong cùng một cụm và tách cụm sau đó", () => {
    expect(layoutLanes([0, 20, 60, 400], 54)).toEqual([
      { lane: 0, lanes: 2 },
      { lane: 1, lanes: 2 },
      { lane: 0, lanes: 2 },
      { lane: 0, lanes: 1 },
    ]);
  });
  it("danh sách rỗng", () => {
    expect(layoutLanes([], 54)).toEqual([]);
  });
});
