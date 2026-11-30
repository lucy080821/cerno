import { ORDERS_SHEET_NAME, ORDERS_SPREADSHEET_ID } from "@/lib/orders/canonical";
import type { VerticalId } from "@/lib/verticals/registry";

/**
 * Cảnh báo theo cửa hàng ở TỪNG subdomain đọc đúng loại dữ liệu của subdomain đó: bán hàng (ecom, host gốc) dùng nguồn
 * "Đơn hàng đa kênh" (kèm cột lãi), còn quảng cáo / mạng xã hội / website dùng các nguồn KHÔNG phải đơn hàng của workspace
 * (file tải lên, Google Sheet, kênh YouTube...). Hàm thuần để dùng chung cho API và kiểm thử.
 */
export interface ScopedSource {
  id: string;
  spreadsheet_id: string | null;
  sheet_name: string | null;
}

export const isOrdersSource = (s: Pick<ScopedSource, "spreadsheet_id" | "sheet_name">) =>
  s.spreadsheet_id === ORDERS_SPREADSHEET_ID && s.sheet_name === ORDERS_SHEET_NAME;

/** true = subdomain dùng dữ liệu đơn hàng (ecom hoặc host gốc). */
export const usesOrders = (vertical: VerticalId | null | undefined) => !vertical || vertical === "ecom";

/** Các nguồn hiện ở trang Cảnh báo của subdomain. */
export function sourcesForVertical<T extends ScopedSource>(sources: T[], vertical: VerticalId | null | undefined): T[] {
  const orders = usesOrders(vertical);
  return sources.filter((s) => isOrdersSource(s) === orders);
}
