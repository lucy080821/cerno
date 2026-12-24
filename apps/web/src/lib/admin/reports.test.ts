import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { layoutTables, linkPath, RELATIONS, TABLE_NOTES } from "./relations";
import { METRICS, pivotCohort, REPORTS, reportDays, reportSql } from "./reports";

const sql = fs.readFileSync(path.resolve(__dirname, "../../../../../supabase/migrations/0054_admin_sql.sql"), "utf8");
const views = new Map([...sql.matchAll(/create or replace view analytics\.(\w+) as([\s\S]*?);/g)].map((m) => [m[1]!, m[2]!]));

describe("báo cáo phân tích", () => {
  it("khoảng ngày chỉ nhận giá trị trong danh sách", () => {
    expect(reportDays("30")).toBe(30);
    expect(reportDays("1; drop table x")).toBe(90);
    expect(reportDays(["30", "90"])).toBe(90);
  });
  it("mọi khối: mã không trùng, thay hết {days}, cột hiển thị có trong câu SQL", () => {
    for (const r of REPORTS) {
      expect(new Set(r.blocks.map((b) => b.id)).size).toBe(r.blocks.length);
      for (const b of r.blocks) {
        const q = reportSql(b, 30);
        expect(q).not.toContain("{");
        expect(q).not.toMatch(/\bpublic\./);
        for (const c of b.cols) for (const k of [c.key, c.prev]) if (k) expect(q, `${r.id}/${b.id}`).toMatch(new RegExp(`\\b${k}\\b`));
      }
    }
    for (const m of METRICS) expect(REPORTS.some((r) => r.id === m.report)).toBe(true);
  });
  it("bảng giữ chân: tuần chưa tới để trống, tuần không ai quay lại là 0", () => {
    expect(pivotCohort([
      { cohort: "a", size: 4, week: 0, users: 4 }, { cohort: "a", size: 4, week: 1, users: 0 }, { cohort: "b", size: 2, week: 0, users: 1 },
    ])).toEqual([{ cohort: "a", size: 4, cells: [4, 0] }, { cohort: "b", size: 2, cells: [1, null] }]);
    expect(pivotCohort([])).toEqual([]);
  });
});

describe("quan hệ bảng", () => {
  it("khớp với các view trong migration", () => {
    expect(views.size).toBe(16);
    expect(Object.keys(TABLE_NOTES).sort()).toEqual([...views.keys()].sort());
    for (const r of RELATIONS) {
      expect(views.get(r.from), `${r.from}.${r.column}`).toMatch(new RegExp(`\\b${r.column}\\b`));
      expect(views.get(r.to)).toMatch(/\bid\b/);
    }
  });
  it("sơ đồ có đủ bảng, kể cả bảng mới, và vẽ được mọi đường nối", () => {
    const tables = [...views.keys(), "bang_moi"].map((name) => ({ name, columns: [{ name: "id" }, ...RELATIONS.filter((r) => r.from === name).map((r) => ({ name: r.column }))] }));
    const { cards } = layoutTables(tables);
    expect(cards.map((c) => c.name).sort()).toEqual(tables.map((t) => t.name).sort());
    for (const r of RELATIONS) expect(linkPath(cards, r)).toMatch(/^M[\d. ]+C/);
    expect(layoutTables([]).cards).toEqual([]);
  });
});
