import type { Slot, Template } from "@dashboard/schema";
import { buildCsv, buildXlsx, type XCell, type XSheet } from "./xlsx";

/**
 * File mẫu cho một mẫu dashboard: sheet "Dữ liệu" có đúng tên cột của mẫu (nhãn của từng vai) + dòng ví dụ, và sheet "Hướng dẫn"
 * ghi từng cột là gì, bắt buộc hay không, kiểu dữ liệu, cùng các tên khác Cerno nhận ra. Người dùng thay dòng ví dụ bằng dữ liệu
 * của mình rồi tải lên: tên cột khớp mẫu nên dashboard chạy ngay, không phải ghép cột.
 */
const TYPE_VI: Record<Slot["type"], string> = { date: "Ngày (yyyy-mm-dd hoặc dd/mm/yyyy)", number: "Số", string: "Chữ" };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const asDate = (v: string) => new Date(`${v}T00:00:00Z`);

export function sampleTable(t: Template): XCell[][] {
  const head = t.slots.map((s) => s.label);
  const body = t.sampleRows.map((r) =>
    t.slots.map((s) => {
      const v = r[s.key];
      if (v === null || v === undefined) return null;
      return s.type === "date" && typeof v === "string" && ISO.test(v) ? asDate(v) : v;
    }),
  );
  return [head, ...body];
}

export function guideSheet(t: Template): XSheet {
  const rows: XCell[][] = [
    [`Hướng dẫn điền: ${t.name}`],
    [t.description],
    [],
    ["Cách dùng"],
    ["1. Mở sheet \"Dữ liệu\", xóa các dòng ví dụ rồi dán dữ liệu của bạn vào, giữ nguyên dòng tiêu đề (tên cột)."],
    ["2. Cột nào bạn không có thì để trống hoặc xóa cả cột (chỉ cột Bắt buộc là cần)."],
    ["3. Trong Cerno: Nguồn dữ liệu > Tải file dữ liệu, chọn file này. Sau đó vào Mẫu dashboard, chọn mẫu này, các cột đã tự khớp."],
    [],
    ["Tên cột", "Kiểu dữ liệu", "Bắt buộc", "Cerno cũng nhận các tên cột này"],
    ...t.slots.map((s): XCell[] => [s.label, TYPE_VI[s.type], s.required ? "Có" : "Không", s.synonyms.slice(0, 8).join(", ")]),
    [],
    ["Lưu ý: số viết dạng 1234,5 hoặc 1.234,5 đều được; ngày viết 2026-03-05 hoặc 05/03/2026. Dòng ví dụ là số bịa để minh họa, không phải số liệu thật."],
  ];
  return { name: "Hướng dẫn", rows, widths: [34, 34, 12, 70], wrap: true };
}

export function sampleXlsx(t: Template): Uint8Array {
  const table = sampleTable(t);
  const data: XSheet = { name: "Dữ liệu", rows: table, header: true, widths: t.slots.map((s) => Math.max(14, Math.min(34, s.label.length + 4))) };
  return buildXlsx([data, guideSheet(t)]);
}

export const sampleCsv = (t: Template): Uint8Array => buildCsv(sampleTable(t));

/** Tên file tải về, không dấu để mọi hệ điều hành đều lưu được. */
export const sampleFilename = (t: Template, ext: "xlsx" | "csv") => `cerno-mau-${t.id}.${ext}`;
