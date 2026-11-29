import { describe, expect, it } from "vitest";
import { findHeaderRow, formatDateCell, tableFromRaw } from "./table";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("tableFromRaw", () => {
  it("giữ nguyên kiểu thật của ô Excel: số 1.234 không bị đọc thành 1234", () => {
    const t = tableFromRaw([["Ngày", "Chi phí", "Tên"], [d("2026-03-05"), 1.234, "A"], [d("2026-03-06"), 20, "B"]])!;
    expect(t.columns).toEqual([{ name: "Ngày", type: "date" }, { name: "Chi phí", type: "number" }, { name: "Tên", type: "string" }]);
    expect(t.rows[0]).toEqual({ Ngày: "2026-03-05", "Chi phí": 1.234, Tên: "A" });
  });
  it("CSV (mọi ô là chữ): đoán số kiểu Việt, ngày dd/mm/yyyy, bỏ ô '-'", () => {
    const t = tableFromRaw([["Ngày", "Doanh thu"], ["05/03/2026", "1.234,5"], ["06/03/2026", "2.000"], ["07/03/2026", "-"]])!;
    expect(t.columns.map((c) => c.type)).toEqual(["date", "number"]);
    expect(t.rows.map((r) => r["Doanh thu"])).toEqual([1234.5, 2000, null]);
  });
  it("tìm dòng tiêu đề sau vài dòng tiêu đề báo cáo, bỏ dòng và cột trống", () => {
    const t = tableFromRaw([["Báo cáo tháng 3"], [], ["Kênh", "Lượt xem", null], ["A", 10, null], [null, null, null], ["B", 5, null]])!;
    expect(t.headerRow).toBe(2);
    expect(t.columns.map((c) => c.name)).toEqual(["Kênh", "Lượt xem"]);
    expect(t.rows).toHaveLength(2);
    expect(t.skippedBlank).toBe(1);
  });
  it("tiêu đề trùng hoặc trống được đặt tên riêng", () => {
    const t = tableFromRaw([["A", "A", ""], [1, 2, 3]])!;
    expect(t.columns.map((c) => c.name)).toEqual(["A", "A (2)", "Cột 3"]);
  });
  it("cột thời lượng h:mm:ss thành số giây", () => {
    const t = tableFromRaw([["Video", "Thời lượng"], ["a", "1:02:03"], ["b", "0:45"]])!;
    expect(t.columns[1]).toEqual({ name: "Thời lượng", type: "number", unit: "giây" });
    expect(t.rows.map((r) => r["Thời lượng"])).toEqual([3723, 45]);
  });
  it("cột trộn số và chữ là chữ; cột boolean", () => {
    const t = tableFromRaw([["X", "Y"], [1, true], ["abc", false]])!;
    expect(t.columns.map((c) => c.type)).toEqual(["string", "boolean"]);
  });
  it("bảng rỗng → null", () => {
    expect(tableFromRaw([])).toBeNull();
    expect(tableFromRaw([[null, null]])).toBeNull();
  });
  it("findHeaderRow và formatDateCell", () => {
    expect(findHeaderRow([["x"], ["a", "b"]])).toBe(1);
    expect(formatDateCell(new Date("2026-03-05T14:30:00Z"))).toBe("2026-03-05 14:30");
  });
});
