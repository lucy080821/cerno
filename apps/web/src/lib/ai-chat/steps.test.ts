import { describe, expect, it } from "vitest";
import { MAX_STEPS, pushStep } from "./steps";

describe("pushStep", () => {
  it("bỏ dòng trống và trùng liền kề", () => {
    let s: string[] = [];
    s = pushStep(s, "  ");
    s = pushStep(s, "Đang tính doanh thu");
    s = pushStep(s, "Đang tính doanh thu");
    s = pushStep(s, "Đang đối chiếu");
    s = pushStep(s, "Đang tính doanh thu");
    expect(s).toEqual(["Đang tính doanh thu", "Đang đối chiếu", "Đang tính doanh thu"]);
  });
  it("giới hạn số bước", () => {
    let s: string[] = [];
    for (let i = 0; i < MAX_STEPS + 5; i++) s = pushStep(s, `b${i}`);
    expect(s).toHaveLength(MAX_STEPS);
  });
});
