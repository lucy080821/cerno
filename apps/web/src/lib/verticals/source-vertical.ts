import type { ColumnInfo } from "@dashboard/schema";
import { ORDERS_SPREADSHEET_ID } from "@/lib/orders/canonical";
import { isYoutubeDailySourceId, isYoutubeSourceId } from "@/lib/youtube/api";
import { isYoutubeAnalyticsSourceId } from "@/lib/youtube/analytics";
import type { VerticalId } from "./registry";
import { bestProfile } from "./todos";

/**
 * Dữ liệu của một nguồn thuộc subdomain nào (để trang Nguồn dữ liệu chia nhóm và gắn nhãn cho dễ nhận biết):
 * nguồn đơn hàng → bán hàng; nguồn YouTube → mạng xã hội; còn lại (Google Sheet, file bất kỳ) tự nhận ra bằng cột, thử theo thứ tự
 * quảng cáo → mạng xã hội → website/SEO (báo cáo quảng cáo cũng có cột ngày, hiển thị, nhấp nên phải thử quảng cáo trước).
 * null = chưa nhận ra loại dữ liệu (dùng chung cho dashboard tự thiết kế).
 */
const ORDER: VerticalId[] = ["ad", "social", "digital"];

export function sourceVertical(spreadsheetId: string | null | undefined, columns: ColumnInfo[]): VerticalId | null {
  if (spreadsheetId === ORDERS_SPREADSHEET_ID) return "ecom";
  if (isYoutubeSourceId(spreadsheetId) || isYoutubeDailySourceId(spreadsheetId) || isYoutubeAnalyticsSourceId(spreadsheetId)) return "social";
  if (!Array.isArray(columns) || columns.length === 0) return null;
  for (const v of ORDER) if (bestProfile(v, columns)) return v;
  return null;
}
