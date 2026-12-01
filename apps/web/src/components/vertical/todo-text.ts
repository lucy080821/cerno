import { compact, count, dayText, pct, vnd } from "@/components/profit/format";
import type { VTodo } from "@/lib/verticals/todos";

/**
 * Câu chữ của việc cần làm theo subdomain, soạn từ số liệu trong `params` bằng mẫu cố định (để dịch được; bản dịch ở lib/i18n/en/apps.ts,
 * khoá có {0}, {1}... theo thứ tự xuất hiện). `subject` là tên người dùng đặt (chiến dịch, từ khóa, trang) nên giao diện không dịch phần đó.
 */
export interface VTodoText {
  title: string;
  detail: string;
  action: string;
}

const n = (t: VTodo, k: string): number => (typeof t.params[k] === "number" ? (t.params[k] as number) : 0);
const s = (t: VTodo, k: string): string => String(t.params[k] ?? "");
const whole = (x: number) => Math.round(x).toLocaleString("vi-VN");
const one = (x: number) => (Math.round(x * 10) / 10).toLocaleString("vi-VN");

export function verticalTodoText(t: VTodo): VTodoText {
  const who = t.subject ?? "";
  const open = "Xem dashboard";
  const analysis = "Xem phân tích";
  switch (t.kind) {
    case "connect_data":
      return t.vertical === "ad"
        ? { title: "Tải báo cáo quảng cáo để nhận gợi ý", detail: "Xuất báo cáo chiến dịch (chia theo Ngày) từ Meta, Google, TikTok hoặc Shopee Ads rồi tải lên. Cerno sẽ tự tìm chiến dịch chi nhiều mà không ra đơn.", action: "Tải báo cáo" }
        : t.vertical === "social"
          ? { title: "Kết nối kênh để nhận gợi ý", detail: "Kết nối YouTube Analytics hoặc tải số liệu theo ngày từ Facebook, TikTok, Instagram. Cerno sẽ báo khi tiếp cận hay tương tác giảm.", action: "Thêm dữ liệu kênh" }
          : { title: "Tải số liệu website để nhận gợi ý", detail: "Tải báo cáo Google Analytics 4 hoặc Search Console (có cột Ngày). Cerno sẽ tìm từ khóa đáng đẩy và trang có vấn đề.", action: "Tải số liệu" };
    case "stale_data":
      return { title: `Tải báo cáo mới (dữ liệu dừng ở ngày ${dayText(s(t, "date"))})`, detail: `Báo cáo mới nhất là ngày ${dayText(s(t, "date"))}, cách đây ${count(n(t, "days"))} ngày. Tải bản mới để các gợi ý phản ánh tình hình hiện tại.`, action: "Tải báo cáo" };
    case "missing_columns":
      return { title: `File thiếu cột ${s(t, "columns")}`, detail: `Chưa tính được ${s(t, "metric")} vì file không có cột này. Xuất lại báo cáo kèm các cột trên rồi tải lên.`, action: "Tải báo cáo" };
    case "ad_no_result":
      return { title: `${who} tiêu ${vnd(n(t, "spend"))} mà chưa có chuyển đổi`, detail: "Trong 14 ngày gần nhất chiến dịch này không có chuyển đổi nào. Tạm dừng hoặc kiểm tra lại mục tiêu, nhóm đối tượng và trang đích.", action: open };
    case "ad_roas_low":
      return { title: `${who} đang lỗ: chi ${vnd(n(t, "spend"))}, thu ${vnd(n(t, "revenue"))}`, detail: `Trong 14 ngày gần nhất, mỗi 1.000đ chi chỉ thu về ${whole(n(t, "roas") * 1000)}đ (ROAS ${one(n(t, "roas"))}). Giảm ngân sách hoặc tối ưu đối tượng và mẫu quảng cáo.`, action: open };
    case "ad_cpa_up":
      return { title: `CPA của ${who} tăng ${whole(n(t, "pct"))}%`, detail: `CPA tuần qua ${vnd(n(t, "cpa"))}, tuần trước ${vnd(n(t, "prevCpa"))}. Kiểm tra mẫu quảng cáo bị chai, đối tượng đã bão hòa hoặc giá thầu.`, action: open };
    case "ad_ctr_low":
      return { title: `CTR của ${who} chỉ ${pct(n(t, "ctr"), 2)}`, detail: `${compact(n(t, "impressions"))} lượt hiển thị nhưng ít người nhấp. Thử đổi hình ảnh, tiêu đề hoặc lời kêu gọi.`, action: open };
    case "so_followers_loss":
      return { title: `${who} đang mất người theo dõi`, detail: `Số người theo dõi giảm ${count(Math.abs(n(t, "delta")))} trong 7 ngày gần nhất. Xem lại nội dung đã đăng và tần suất đăng.`, action: analysis };
    case "so_reach_drop":
      return { title: `Tiếp cận của ${who} giảm ${whole(n(t, "pct"))}%`, detail: `Tuần qua ${compact(n(t, "reach"))} lượt tiếp cận, tuần trước ${compact(n(t, "prevReach"))}. Xem bài nào kéo tiếp cận và đăng thêm dạng nội dung đó.`, action: analysis };
    case "so_engagement_drop":
      return { title: `Tương tác trên ${who} giảm`, detail: `Tỷ lệ tương tác ${pct(n(t, "rate"), 1)} so với ${pct(n(t, "prevRate"), 1)} tuần trước. Thử bài có câu hỏi hoặc lời kêu gọi bình luận.`, action: analysis };
    case "so_no_posts":
      return { title: `${who} chưa có bài nào tuần này`, detail: `Tuần trước có ${count(n(t, "prevPosts"))} bài nhưng tuần này chưa đăng. Đăng đều giúp giữ tiếp cận.`, action: analysis };
    case "yt_no_upload":
      return { title: `Đã ${count(n(t, "days"))} ngày chưa đăng video mới`, detail: `Video gần nhất đăng ngày ${dayText(s(t, "date"))}. Kênh đăng đều thường giữ được lượt xem tốt hơn.`, action: analysis };
    case "yt_underperform":
      return { title: "Video mới đang thấp hơn các video trước", detail: `3 video gần nhất có trung vị ${compact(n(t, "recent"))} lượt xem, so với ${compact(n(t, "baseline"))} của 10 video trước đó. Xem lại tiêu đề, ảnh bìa và chủ đề.`, action: analysis };
    case "yt_best":
      return { title: `Làm tiếp chủ đề của "${who}"`, detail: `Đây là video có nhiều lượt xem nhất trong 90 ngày gần nhất (${compact(n(t, "views"))} lượt xem). Thử làm phần tiếp theo hoặc video cùng chủ đề.`, action: analysis };
    case "web_traffic_drop":
      return { title: `Lượt truy cập tuần qua giảm ${whole(n(t, "pct"))}%`, detail: `${compact(n(t, "sessions"))} lượt so với ${compact(n(t, "prev"))} tuần trước. Xem nguồn nào giảm và website có thay đổi gì gần đây không.`, action: open };
    case "web_bounce_up":
      return { title: `Tỷ lệ thoát tăng lên ${one(n(t, "bounce"))}%`, detail: `Tuần trước là ${one(n(t, "prevBounce"))}%. Kiểm tra tốc độ tải trang và trang đích của quảng cáo.`, action: open };
    case "web_conv_drop":
      return { title: `Chuyển đổi giảm ${whole(n(t, "pct"))}%`, detail: `${count(n(t, "conversions"))} chuyển đổi tuần qua so với ${count(n(t, "prev"))} tuần trước. Kiểm tra biểu mẫu, nút kêu gọi và trang thanh toán.`, action: open };
    case "web_source_drop":
      return { title: `Nguồn "${who}" giảm ${whole(n(t, "pct"))}% lượt truy cập`, detail: `${compact(n(t, "sessions"))} lượt tuần qua, tuần trước ${compact(n(t, "prev"))}. Kiểm tra chiến dịch hoặc liên kết của nguồn này.`, action: open };
    case "web_page_bounce":
      return { title: `Trang ${who} có tỷ lệ thoát cao (${one(n(t, "bounce"))}%)`, detail: `${compact(n(t, "sessions"))} lượt truy cập trong 14 ngày gần nhất. Cải thiện phần đầu trang và lời kêu gọi hành động.`, action: open };
    case "seo_clicks_drop":
      return { title: `Lượt nhấp từ Google giảm ${whole(n(t, "pct"))}%`, detail: `${compact(n(t, "clicks"))} lượt nhấp tuần qua, tuần trước ${compact(n(t, "prev"))}. Xem từ khóa và trang nào tụt vị trí.`, action: open };
    case "seo_near_page1":
      return { title: `Từ khóa "${who}" gần trang 1 (vị trí ${one(n(t, "position"))})`, detail: `${compact(n(t, "impressions"))} lượt hiển thị trong 28 ngày gần nhất. Bổ sung nội dung và liên kết nội bộ để lên trang 1.`, action: open };
    case "seo_low_ctr":
      return { title: `"${who}" hiển thị nhiều nhưng ít người nhấp (CTR ${pct(n(t, "ctr"), 2)})`, detail: `${compact(n(t, "impressions"))} lượt hiển thị, vị trí ${one(n(t, "position"))}. Viết lại tiêu đề và mô tả để thu hút nhấp.`, action: open };
  }
}

export const VERTICAL_TODO_PAGE: Record<"ad" | "social" | "digital", { title: string; desc: string; empty: string }> = {
  ad: { title: "Việc cần tối ưu", desc: "Gợi ý từ báo cáo quảng cáo của bạn: chiến dịch tốn tiền mà không ra đơn, lỗ, CPA tăng, CTR thấp.", empty: "Chưa thấy chiến dịch nào cần xử lý trong báo cáo hiện tại." },
  social: { title: "Việc cần làm cho kênh", desc: "Gợi ý từ số liệu kênh của bạn: mất người theo dõi, tiếp cận hay tương tác giảm, kênh ngừng đăng bài.", empty: "Kênh của bạn đang ổn định, chưa có việc nào cần làm." },
  digital: { title: "Việc cần làm cho website và SEO", desc: "Gợi ý từ Analytics và Search Console: lượt truy cập giảm, trang thoát cao, từ khóa đáng đẩy lên trang 1.", empty: "Website của bạn đang ổn định, chưa có việc nào cần làm." },
};
