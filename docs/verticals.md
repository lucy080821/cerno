# Kế hoạch: subdomain theo vertical (đã chốt thiết kế 26–29/11/2026; khung bước 0–2 đã làm 29/11/2026)

Mục tiêu: tách Cerno thành nhiều "ứng dụng" theo mục đích, mỗi cái một subdomain với giao diện đặc thù riêng, dùng chung tài khoản và hạ tầng.
Phiên mới (hoặc người mới) đọc file này TRƯỚC khi làm. Việc đầu tiên khi bắt đầu: xác nhận với người dùng rồi làm theo mục "Thứ tự làm".

## Trạng thái (29/11/2026)
- **Bước 0 xong**: `hosting_websites_add-domain` (subdomain, `usePublicDirectory: true`) tạo được cả bốn `ecom|ad|social|digital.cerno.cloud`; DNS tự có, SSL tự cấp sau ~1–3 phút, trả đúng app Next.js (header `x-powered-by: Next.js`). Dùng chung thư mục `public_html` với `cerno.cloud` nên chỉ một lần deploy. Gỡ bằng `hosting_websites_remove-domain`. CHƯA kiểm: header `x-forwarded-host` có tới middleware trên production không (code đã dùng cả `x-forwarded-host` lẫn `host`; kiểm bằng cách mở `https://ad.cerno.cloud/` sau khi deploy, phải ra trang "Sắp có").
- **Bước 1–3 và nội dung ad/social/digital đã làm** (xem mục "Subdomain theo vertical" trong CLAUDE.md): khung + định tuyến theo host + cookie dùng chung + bảng chọn ứng dụng; tải CSV/Excel bất kỳ; 5 mẫu dashboard mới + file mẫu .xlsx/.csv; trang chủ riêng và menu riêng từng vertical; YouTube công khai; trang `/guide` và ảnh hướng dẫn ở `docs/guide/`. Code nằm ở nhánh làm việc, chỉ lên production khi merge vào `main` (Hostinger tự deploy từ `main`).
- **Việc người dùng phải tự làm**: (1) merge vào `main` để deploy (Hostinger đã có `NEXT_PUBLIC_SITE_URL`); (2) đăng nhập lại MỘT lần sau khi deploy (cookie phiên đổi sang dùng chung); (3) muốn có YouTube: tạo khoá API trong Google Cloud (bật YouTube Data API v3) rồi thêm biến `YOUTUBE_API_KEY` ở hPanel > Node.js > Environment variables (API của Hostinger thay TOÀN BỘ biến một lượt nên đừng dùng nó để thêm lẻ) rồi build lại; (4) kiểm `https://ad.cerno.cloud/` ra trang chủ vertical (chỗ duy nhất chưa kiểm chứng: header host gốc có tới middleware trên Hostinger không).
- **Chưa làm**: hồ sơ cột riêng cho báo cáo Meta/Google/TikTok/Shopee Ads, GA4/Search Console/Facebook/TikTok qua API, Google Sheet mẫu, top N cho biểu đồ nhiều nhóm, ghim/sắp xếp ô trong bảng chọn ứng dụng, theme cho editor.

## Lý do
App hiện chỉ có luồng tải file ĐƠN HÀNG bán hàng (cộng Google Sheet), nên mất khách ở các mảng khác (vd người theo dõi kênh YouTube). Editor dashboard, biểu đồ, bộ lọc, trường tính toán, dự báo, báo cáo, cảnh báo đều không phụ thuộc đơn hàng, nên dùng lại được cho mọi vertical.

## Vertical
| Subdomain | Dành cho | Dữ liệu đưa vào | Chỉ số chính | Màu nhấn |
|---|---|---|---|---|
| `cerno.cloud` (gốc) | Trang giới thiệu + bảng chọn ứng dụng | | | tím #6d5efc → xanh ngọc #19c3b1 |
| `ecom` | Người bán Shopee, TikTok, Lazada, Facebook | File đơn hàng, Google Sheet | Lãi từng đơn, hoàn/hủy, giá vốn, phí sàn | tím #6d5efc |
| `ad` | Người chạy quảng cáo, cả quảng cáo của sàn | Báo cáo xuất từ Meta, Google, TikTok Ads, Shopee Ads (CSV/Excel) | Chi phí, CPM, CPC, CTR, CPA, ROAS theo chiến dịch/nhóm | xanh dương #2563eb |
| `social` | Người quản lý kênh mạng xã hội, KOL, creator | Số liệu Facebook Page, TikTok, YouTube, Instagram | Tăng trưởng người theo dõi, tiếp cận, tương tác, bài tốt nhất | hồng #db2777 |
| `digital` | Người làm website, SEO, email | Google Search Console, GA4, báo cáo email (xuất file) | Lượt truy cập, từ khóa, tỷ lệ thoát, chuyển đổi | xanh lam ngọc #0891b2 |

Ranh giới: `digital` = website + SEO + email, tách hẳn `ad` (quảng cáo trả phí) và `social` (mạng xã hội).
Màu nhấn tránh xanh lá/đỏ/vàng cam vì đang mang nghĩa lãi/lỗ/cảnh báo trong KPI và biểu đồ.
Vertical bổ sung đã gợi ý (HỎI người dùng chọn cái nào, đừng tự làm): `fnb` (quán cà phê/nhà hàng, POS KiotViet/iPOS), `agency` (báo cáo cho khách từ ad+social+digital, nhóm dễ trả tiền nhất), `finance` (thu chi), `sales` (phễu khách B2B), `edu`, `stock` (có thể gộp vào ecom).

## Kiến trúc đã chốt
- MỘT codebase, MỘT app Next.js, nhiều subdomain. Middleware đọc host (`Host`/`x-forwarded-host`) rồi rewrite sang route group riêng: `/(ecom)`, `/(ad)`, `/(social)`, `/(digital)`.
- Registry `verticals/` (nguồn duy nhất): host, tên, logo/icon, màu nhấn, menu trái, tính năng bật, bộ mẫu dashboard, ngữ cảnh AI, bảng cột chuẩn, file mẫu. Bảng chọn ứng dụng, menu, theme đều đọc từ đây.
- Khung chung dùng chung: thanh trên, tìm kiếm, khung chat AI, editor, cảnh báo/báo cáo, gói. Mỗi vertical khác nhau ở menu, trang tổng quan, theme, mẫu dashboard, bảng cột chuẩn, câu gợi ý/ngữ cảnh AI.
- Một tài khoản, một workspace cho mọi vertical (nguồn dữ liệu gắn nhãn vertical). Gói/hạn mức tính chung. Editor dùng chung.
- Khung PHẢI chạy được cả khi Hostinger chỉ cho "mỗi subdomain một website" (kịch bản B: biến môi trường `VERTICAL`, cùng repo, nhiều lần build). Đừng ràng buộc cứng vào middleware.
- Đăng nhập dùng chung: cookie phiên Supabase `domain=.cerno.cloud` (`@supabase/ssr` `cookieOptions`); Supabase Redirect URLs thêm `https://*.cerno.cloud/**` (người dùng tự chỉnh trên Supabase/Google nếu không có quyền, hướng dẫn rõ); sửa `lib/auth/next.ts` (đang giả định một host). Dev local dùng `ecom.localhost:3000`.
- Liên kết giữa vertical: chi phí quảng cáo của `ad` nên đổ thẳng vào lãi của `ecom`, thay cho file chi phí quảng cáo riêng hiện nay (khung "Chi phí quảng cáo" ở `/costs`).

## Yêu cầu bổ sung
1. **File mẫu cho từng vertical**: một file Excel (.xlsx) VÀ một Google Sheet mẫu, cố gắng đầy đủ (nhiều cột/sheet thực dụng, có dòng ví dụ, ghi chú cách điền, định dạng ngày/số đúng chuẩn Cerno nhận diện) để người dùng tải về và tự thêm dữ liệu. Giao diện từng vertical có nút "Tải file mẫu Excel" và "Sao chép Google Sheet mẫu" (đã có cơ chế `sampleSheetId` ở `content/templates`). `.xlsx` sinh bằng script (vd python openpyxl), đặt ở `public/` hoặc sinh qua route; tên cột phải khớp bảng cột chuẩn/vai của mẫu dashboard để dán dữ liệu vào là dashboard mẫu chạy ngay. Không tạo được Google Sheet tự động thì làm sẵn .xlsx, hướng dẫn người dùng nhập vào Drive và hỏi id Sheet để gắn `sampleSheetId`.
2. **Cái nào lấy được từ nền tảng thì lấy từ nền tảng** (kết nối trực tiếp thay vì tải file). Ưu tiên API công khai/ít rào cản: YouTube Data API v3 bằng API key lấy được số liệu CÔNG KHAI của kênh/video (người đăng ký, lượt xem, thích, bình luận) không cần OAuth duyệt, hợp `social` (người dùng nhập link/ID kênh, server đồng bộ định kỳ vào `source_rows`). API cần OAuth/duyệt app (YouTube Analytics, Meta Marketing/Pages, TikTok, GA4, Search Console): nêu rõ rào cản, làm khung chờ, trước mắt dùng file/Sheet mẫu. Nguyên tắc cũ: mã hoá thông tin truy cập nguồn của khách; cập nhật `/privacy` và `/terms` khi thêm nguồn/nhà cung cấp mới.
3. **Tải file CSV/Excel BẤT KỲ làm nguồn dữ liệu** (hiện chỉ có luồng đơn hàng đa kênh), có xem trước kiểu cột như nguồn Sheet, để khách social/YouTube không cần Google Sheet. Kèm bộ mẫu dashboard YouTube/social dựa trên số liệu xuất từ YouTube Studio.
4. **Bảng chọn ứng dụng (app launcher) sau đăng nhập**, kiểu lưới ô vuông biểu tượng + tên bên dưới (tham khảo màn hình chọn ứng dụng của Odoo, KHÔNG sao chép icon của họ): hiện một bảng hình chữ nhật chứa các ô, mỗi vertical một ô (ô vuông bo góc nền trắng bóng nhẹ, biểu tượng phẳng nhiều màu, tên bên dưới); bấm ô chuyển tới subdomain (vẫn đăng nhập nhờ cookie `.cerno.cloud`).
   - Trang riêng (vd `/apps` trên `cerno.cloud` gốc) và là trang đích mặc định sau đăng nhập thay cho `/dashboards`. Kiểm tra lại mọi chỗ đang "đã đăng nhập thì chuyển tới /dashboards": middleware, trang chủ, `/login`, `auth/callback`, luồng `next` đã nhớ; tránh vòng lặp chuyển hướng.
   - Ô gồm ecom, ad, social, digital + "Dashboard" (editor tổng quát) + Hỏi AI nếu hợp; vertical chưa làm hiện mờ nhãn "Sắp có".
   - Nhớ vertical dùng gần nhất, cho ghim/sắp xếp (`user_metadata` hoặc localStorage); người mới chưa có dữ liệu vẫn thấy bảng.
   - Nút "lưới 9 chấm" ở thanh trên (`GlobalBar`) của MỌI vertical để mở nhanh bảng chọn.
   - Icon SVG riêng tự vẽ theo màu nhấn từng vertical; responsive (điện thoại 2–3 cột); có i18n VI/EN và test (độ phủ i18n, đủ ô theo registry, đường dẫn đúng host dev/prod).

## Thứ tự làm
0. **Thử hạ tầng Hostinger** (cần connector Hostinger, phiên phải có `mcp__Hostinger_Connector__*`). Trạng thái đã biết (26/11/2026): website `cerno.cloud` là Node.js (Next.js standalone, Node 22), vhost addon, username `u892530651`, tự deploy từ nhánh `main` của `github.com/lucy080821/cerno`, CHƯA có subdomain nào, DNS do Hostinger quản lý (`@` ALIAS `cerno.cloud.cdn.hstgr.net`, `www` CNAME `.cdn.hstgr.net`). Thử `hosting_websites_add-domain` (type subdomain, name `ecom`, `usePublicDirectory: true`) cho domain `cerno.cloud`; kiểm tra `ecom.cerno.cloud` có ra app không, header host gốc có tới middleware không, SSL/DNS có tự cấp không. Gỡ lại bằng `hosting_websites_remove-domain`. Đây là thay đổi hạ tầng thật: có gì bất thường thì dừng và báo người dùng.
1. Khung vertical + theme + định tuyến theo host + đăng nhập dùng chung + registry.
2. Chuyển app hiện tại thành `ecom`; `cerno.cloud` gốc thành trang giới thiệu + bảng chọn ứng dụng (yêu cầu 4).
3. Tải CSV/Excel bất kỳ + `social` (YouTube công khai qua API key, mẫu dashboard, file mẫu).
4. `ad` (bảng chuẩn quảng cáo đa nền tảng, báo cáo Meta/Google/TikTok/Shopee Ads xuất CSV, nối chi phí vào lãi của ecom, file mẫu).
5. `digital` (GA4/Search Console xuất file + mẫu).
Mỗi bước commit riêng, báo kết quả ngắn gọn.

## Ghi chú vận hành
- Lịch chạy "phiên mới" (create_trigger với phiên mới) KHÔNG gắn được repo và connector trong tổ chức này: phiên khởi động với thư mục rỗng và không làm được gì (đã thử 29/11/2026). Muốn làm thì mở phiên có repo `cerno` + connector Hostinger rồi bảo "bắt đầu làm subdomain theo vertical"; mọi quyết định đã nằm trong file này.
- Hạn mức Claude gói Pro có hạn: làm gọn, tránh đọc file lớn không cần thiết (`CLAUDE.md` đã rất dài).
