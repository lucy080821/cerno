import { describe, expect, it, vi } from "vitest";
vi.mock("./api", () => ({ api: {}, ApiError: Error }));
import { calendarDays } from "./CalendarView";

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
