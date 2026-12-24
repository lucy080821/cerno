import { describe, expect, it } from "vitest";
import { explainSqlError, exportTable, groupCatalog, numericColumns, suggest, tokenize } from "./sql";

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

describe("suggest", () => {
  const T = groupCatalog([["posts", "id", "uuid"], ["posts", "platform", "text"], ["posts", "status", "text"], ["users", "id", "uuid"], ["users", "email_masked", "text"], ["payments", "amount_vnd", "int"]]);
  /** `|` = con trỏ. */
  const at = (s: string, force = false) => suggest(s.replace("|", ""), s.indexOf("|"), T, force)?.items.map((x) => x.label) ?? [];
  it("bảng sau from/join, kể cả sau dấu phẩy và CTE", () => {
    expect(at("select * from |")).toEqual(["posts", "users", "payments", "analytics"]);
    expect(at("select * from p|")).toEqual(["posts", "payments"]);
    expect(at("select * from posts p, u|")).toEqual(["users"]);
    expect(at("select * from posts join us|")[0]).toBe("users");
    expect(at("select * from analytics.|")).toEqual(["posts", "users", "payments"]);
    expect(at("with top as (select 1) select * from t|")[0]).toBe("top");
  });
  it("cột theo bí danh, theo bảng đang dùng, và khi chưa có from", () => {
    expect(at("select u.| from posts p join users u on true")).toEqual(["id", "email_masked"]);
    expect(at("select x.| from posts p")).toEqual([]);
    expect(at("select pl| from posts")).toEqual(["platform"]);
    expect(at("select em| from posts")).toEqual([]);
    expect(at("select em|")).toEqual(["email_masked"]);
    expect(at("select 1 from posts group by platform, st|")[0]).toBe("status");
  });
  it("không chen vào chuỗi, ghi chú, số, chữ đã đủ; câu trước dấu ; không ảnh hưởng", () => {
    for (const s of ["select 'pl|", "-- fr|", "select 1|", "select 1 from|", "select |"]) expect(at(s), s).toEqual([]);
    expect(at("select |", true).length).toBeGreaterThan(5);
    expect(at("select * from users; select pl| from posts")).toEqual(["platform"]);
  });
  it("giữ chữ hoa của từ khoá, hàm có dấu ngoặc", () => {
    expect(suggest("SEL", 3, T)?.items[0]).toMatchObject({ insert: "SELECT" });
    expect(suggest("select cou", 10, T)).toMatchObject({ from: 7, items: [{ insert: "count(" }] });
  });
});
