import { describe, expect, it } from "vitest";
import { explainSqlError, exportTable, groupCatalog, numericColumns, tokenize } from "./sql";

describe("tokenize", () => {
  it("ghép lại đúng chuỗi gốc, kể cả chuỗi/ghi chú chưa đóng", () => {
    for (const q of ["select 'a''b', \"Cột\" from x -- ghi chú\nwhere n >= 1.5", "select 'chưa đóng", "/* chưa đóng", "select $$a$$, tên_cột", ""]) expect(tokenize(q).map((t) => t.text).join("")).toBe(q);
  });
  it("phân loại", () => {
    const kinds = Object.fromEntries(tokenize("SELECT count(*), 12 FROM posts WHERE s = 'from' -- where").map((t) => [t.text, t.kind]));
    expect(kinds).toMatchObject({ SELECT: "keyword", count: "func", "12": "number", FROM: "keyword", "'from'": "string", "-- where": "comment" });
  });
});

describe("explainSqlError", () => {
  it("lỗi hay gặp có lời giải thích, lỗi cú pháp giữ nguyên", () => {
    expect(explainSqlError("42P11", "cannot open DELETE query as cursor")).toContain("Chỉ chạy được câu đọc");
    expect(explainSqlError("42P11", "cannot open multi-query plan as cursor")).toContain("một câu SQL");
    expect(explainSqlError("42703", 'column "x" does not exist')).toBeNull();
  });
});

describe("kết quả", () => {
  it("CSV chặn công thức, giữ số âm; Excel để nguyên", () => {
    expect(exportTable(["a", "b"], [["=1+1", -5], [null, { x: 1 }]], true)).toEqual([["a", "b"], ["'=1+1", -5], [null, '{"x":1}']]);
    expect(exportTable(["a"], [["=1+1"]], false)[1]).toEqual(["=1+1"]);
  });
  it("cột số và gom danh mục", () => {
    expect(numericColumns(["d", "n", "z"], [["a", 1, null], ["b", null, null]])).toEqual([1]);
    expect(groupCatalog([["t", "a", "uuid"], ["t", "b", "text"], ["u", "c", "int"]]).map((t) => [t.name, t.columns.length])).toEqual([["t", 2], ["u", 1]]);
  });
});
