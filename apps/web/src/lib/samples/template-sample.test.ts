import { describe, expect, it } from "vitest";
import { matchColumns } from "@dashboard/schema";
import { TEMPLATES } from "@/content/templates";
import { readSheets } from "@/lib/orders/files";
import { tableFromRaw } from "@/lib/uploads/table";
import { sampleCsv, sampleXlsx } from "./template-sample";
import { buildXlsx } from "./xlsx";

describe("bộ ghi xlsx", () => {
  it("đọc lại đúng chữ, số, ngày, ký tự đặc biệt và tên sheet", async () => {
    const bytes = buildXlsx([
      { name: "Dữ liệu", header: true, rows: [["Ngày", "Tên", "Số"], [new Date("2026-03-05T00:00:00Z"), 'A & <B> "c"', 1234.5], [new Date("2026-03-06T00:00:00Z"), "Việt Nam", 7]] },
      { name: "Hướng dẫn", rows: [["x"]] },
    ]);
    const sheets = await readSheets(bytes, "a.xlsx");
    expect(sheets.map((s) => s.name)).toEqual(["Dữ liệu", "Hướng dẫn"]);
    const t = tableFromRaw(sheets[0]!.rows)!;
    expect(t.columns.map((c) => c.type)).toEqual(["date", "string", "number"]);
    expect(t.rows[0]).toEqual({ Ngày: "2026-03-05", Tên: 'A & <B> "c"', Số: 1234.5 });
  });
});

describe("file mẫu của từng mẫu dashboard", () => {
  it.each(TEMPLATES.map((e) => [e.template.id, e.template] as const))("%s: tải mẫu → đọc lại → mọi cột tự khớp vai, không phải ghép tay", async (_id, t) => {
    const sheets = await readSheets(sampleXlsx(t), "mau.xlsx");
    const table = tableFromRaw(sheets[0]!.rows)!;
    expect(table.rows).toHaveLength(t.sampleRows.length);
    const m = matchColumns(t.slots, table.columns.map((c) => ({ name: c.name, type: c.type })));
    expect(m.unmatched, `vai chưa khớp: ${m.unmatched.join(", ")}`).toEqual([]);
    // Kiểu cột đọc lại đúng kiểu của vai (ngày là ngày, số là số).
    for (const s of t.slots) {
      const col = table.columns.find((c) => c.name === m.mapping[s.key])!;
      expect(col.type, `${s.key}`).toBe(s.type);
    }
  });

  it("CSV mẫu có BOM và đọc lại cùng số dòng", async () => {
    const t = TEMPLATES[0]!.template;
    const csv = sampleCsv(t);
    expect([...csv.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const sheets = await readSheets(csv, "mau.csv");
    expect(tableFromRaw(sheets[0]!.rows)!.rows).toHaveLength(t.sampleRows.length);
  });
});
