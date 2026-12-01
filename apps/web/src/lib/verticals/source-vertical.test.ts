import { describe, expect, it } from "vitest";
import { getTemplateEntry } from "@/content/templates";
import { groupSources } from "@/app/(app)/sources/groups";
import type { OrderSheetRow, SourceRow } from "@/app/(app)/sources/types";
import { sourceVertical } from "./source-vertical";

/** Cột đúng như file mẫu của một mẫu dashboard (nhãn của các vai). */
const colsOf = (templateId: string) => getTemplateEntry(templateId)!.template.slots.map((s) => ({ name: s.label, type: s.type }));

describe("sourceVertical: dữ liệu thuộc subdomain nào", () => {
  it("nguồn đơn hàng → bán hàng; nguồn YouTube (video, theo ngày, Analytics) → mạng xã hội", () => {
    expect(sourceVertical("upload:orders", [])).toBe("ecom");
    expect(sourceVertical("upload:youtube-UC123", [])).toBe("social");
    expect(sourceVertical("upload:ytdaily-UC123", [])).toBe("social");
    expect(sourceVertical("upload:ytan-UC123-daily", [])).toBe("social");
  });
  it("tự nhận ra báo cáo quảng cáo, mạng xã hội, GA4 và Search Console theo cột", () => {
    expect(sourceVertical("upload:file-1", colsOf("quang-cao-da-nen-tang"))).toBe("ad");
    expect(sourceVertical("sheet-x", colsOf("mang-xa-hoi"))).toBe("social");
    expect(sourceVertical("sheet-y", colsOf("website-ga4"))).toBe("digital");
    expect(sourceVertical("sheet-z", colsOf("seo-search-console"))).toBe("digital");
  });
  it("báo cáo quảng cáo không bị nhận nhầm là website dù cũng có cột ngày, hiển thị, nhấp", () => {
    expect(sourceVertical("upload:file-2", colsOf("quang-cao-da-nen-tang"))).not.toBe("digital");
  });
  it("không nhận ra thì null (chưa phân loại), kể cả khi không có cột", () => {
    expect(sourceVertical("sheet-q", [{ name: "Ghi chú", type: "string" }, { name: "Số", type: "number" }])).toBeNull();
    expect(sourceVertical("sheet-q", [])).toBeNull();
    expect(sourceVertical(null, undefined as never)).toBeNull();
  });
});

const src = (id: string, vertical: SourceRow["vertical"]): SourceRow => ({ id, name: id, sheet_name: "t", spreadsheet_id: id, columns: [], row_count: 1, last_synced_at: null, last_error: null, vertical });
const sheet = (id: string): OrderSheetRow => ({ id, name: id, channel: "Shopee", sheet_name: "t", last_synced_at: null, last_error: null, line_count: 1, order_count: 1, warnings: null });

describe("groupSources: chia nhóm theo subdomain", () => {
  it("Sheet đơn hàng vào bán hàng, nhóm rỗng bị bỏ, thứ tự cố định rồi chưa phân loại ở cuối", () => {
    const g = groupSources([src("a", "social"), src("b", null), src("c", "ad"), src("d", "ecom")], [sheet("s1"), sheet("s2")]);
    expect(g.map((x) => x.key)).toEqual(["ecom", "ad", "social", "none"]);
    expect(g[0]!.sheets.length).toBe(2);
    expect(g[0]!.count).toBe(3);
    expect(g.find((x) => x.key === "none")!.vertical).toBeNull();
  });
  it("nhóm của subdomain đang mở đứng đầu", () => {
    const g = groupSources([src("a", "social"), src("c", "ad")], [sheet("s1")], "social");
    expect(g.map((x) => x.key)).toEqual(["social", "ecom", "ad"]);
  });
  it("không có nguồn nào thì không có nhóm", () => {
    expect(groupSources([], [])).toEqual([]);
  });
  it("nguồn cũ chưa có trường vertical coi là chưa phân loại", () => {
    const old = { ...src("o", null) } as SourceRow;
    delete old.vertical;
    expect(groupSources([old], []).map((x) => x.key)).toEqual(["none"]);
  });
});
