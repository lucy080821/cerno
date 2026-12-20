import { describe, expect, it } from "vitest";
import { monthCells } from "./schedule-cal";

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
