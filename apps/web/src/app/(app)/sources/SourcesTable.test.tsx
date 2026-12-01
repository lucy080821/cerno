import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));
vi.mock("@/components/ui/DialogProvider", () => ({ useDialog: () => ({}) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("../dashboards/ImportOrders", () => ({ ImportOrders: () => null }));
vi.mock("../dashboards/UploadSource", () => ({ UploadSource: () => null }));
vi.mock("../dashboards/SourcePreview", () => ({ SourcePreview: () => null }));

import { SourcesTable } from "./SourcesTable";
import type { OrderSheetRow, SourceRow } from "./types";

const src = (id: string, name: string, vertical: SourceRow["vertical"], spreadsheet_id = `upload:file-${id}`): SourceRow => ({ id, name, sheet_name: "t", spreadsheet_id, columns: [], row_count: 5, last_synced_at: null, last_error: null, vertical });
const sheet: OrderSheetRow = { id: "s1", name: "Shopee › orders", channel: "Shopee", sheet_name: "orders", last_synced_at: null, last_error: null, line_count: 10, order_count: 4, warnings: null };

describe("SourcesTable: chia nhóm theo subdomain", () => {
  const html = renderToStaticMarkup(<SourcesTable sources={[src("a", "Báo cáo Meta", "ad"), src("b", "Kênh YouTube", "social", "upload:youtube-UC1"), src("c", "Sổ tay", null)]} orderSheets={[sheet]} />);
  it("có tiêu đề nhóm cho từng subdomain kèm số nguồn, theo thứ tự cố định, nguồn chưa nhận ra ở cuối", () => {
    const at = (t: string) => html.indexOf(t);
    expect(at("Bán hàng")).toBeGreaterThan(-1);
    expect(at("Bán hàng")).toBeLessThan(at("Quảng cáo"));
    expect(at("Quảng cáo")).toBeLessThan(at("Mạng xã hội"));
    expect(at("Mạng xã hội")).toBeLessThan(at("Chưa phân loại"));
    expect(html).toContain("1 nguồn");
  });
  it("mỗi nguồn nằm đúng dưới nhóm của nó", () => {
    const at = (t: string) => html.indexOf(t);
    expect(at("Shopee › orders")).toBeGreaterThan(at("Bán hàng"));
    expect(at("Shopee › orders")).toBeLessThan(at("Báo cáo Meta"));
    expect(at("Báo cáo Meta")).toBeLessThan(at("Kênh YouTube"));
    expect(at("Kênh YouTube")).toBeLessThan(at("Sổ tay"));
  });
  it("có bộ lọc theo subdomain khi có từ hai nhóm; một nhóm thì không cần", () => {
    expect(html).toContain("Lọc theo subdomain");
    expect(html).toContain("Tất cả");
    expect(renderToStaticMarkup(<SourcesTable sources={[src("a", "Báo cáo Meta", "ad")]} orderSheets={[]} />)).not.toContain("Lọc theo subdomain");
  });
  it("subdomain đang mở đứng đầu; chưa có nguồn nào thì hiện lời mời kết nối", () => {
    const h = renderToStaticMarkup(<SourcesTable sources={[src("a", "Báo cáo Meta", "ad")]} orderSheets={[sheet]} current="ad" />);
    expect(h.indexOf("Báo cáo Meta")).toBeLessThan(h.indexOf("Shopee › orders"));
    expect(renderToStaticMarkup(<SourcesTable sources={[]} orderSheets={[]} />)).toContain("Chưa có nguồn dữ liệu nào");
  });
});
