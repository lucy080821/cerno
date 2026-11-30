import { describe, expect, it } from "vitest";
import { sourcesForVertical, usesOrders } from "./vertical-scope";

const S = [
  { id: "orders", spreadsheet_id: "upload:orders", sheet_name: "orders" },
  { id: "yt", spreadsheet_id: "upload:youtube-UC1", sheet_name: "videos" },
  { id: "sheet", spreadsheet_id: "1AbC", sheet_name: "Trang tính1" },
];

describe("sourcesForVertical", () => {
  it("ecom và host gốc chỉ thấy nguồn đơn hàng", () => {
    expect(sourcesForVertical(S, "ecom").map((s) => s.id)).toEqual(["orders"]);
    expect(sourcesForVertical(S, null).map((s) => s.id)).toEqual(["orders"]);
    expect(usesOrders(undefined)).toBe(true);
  });
  it("subdomain khác chỉ thấy nguồn KHÔNG phải đơn hàng", () => {
    for (const v of ["ad", "social", "digital"] as const) expect(sourcesForVertical(S, v).map((s) => s.id)).toEqual(["yt", "sheet"]);
  });
});
