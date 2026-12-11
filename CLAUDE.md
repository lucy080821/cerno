# Cerno: app thiết kế dashboard theo dữ liệu riêng

Tên "Cerno" (Latin *cernere*: nhìn rõ) đổi ở `apps/web/src/lib/site.ts`. Logo: chữ C + chấm dữ liệu, ở `apps/web/src/app/icon.svg` (favicon) và `components/Logo.tsx` (`LogoMark`), hai nơi phải khớp nhau. Tab trình duyệt trong editor hiện tên dashboard của người dùng (`EditorApp.tsx`) nhưng favicon luôn là của Cerno. Icon app mobile (`apps/mobile/assets/*.png`) chưa đổi sang logo mới.

## Tổng quan

App cho người dùng/doanh nghiệp tự thiết kế dashboard từ dữ liệu của họ (kiểu Looker Studio / Power BI).

- **Web (Next.js)**: đăng ký, kết nối dữ liệu, **editor đặt chart tự do** (không dùng lưới), chia sẻ.
- **Mobile (React Native + Expo)**: chỉ **xem**, đổi **filter**, **bình luận**, nhận **push notification**. Không có editor.
- **Không làm desktop app, không làm PWA.**
- **Backend: Supabase** (Auth, Postgres, Realtime). Web và mobile dùng chung một tài khoản và một nguồn dữ liệu.
- **Nguồn dữ liệu: Google Sheets và file đơn hàng Excel/CSV tải lên** (xem mục "File đơn hàng"). Hướng tới người bán online cá nhân (Shopee, TikTok Shop, Facebook), dữ liệu cập nhật mỗi ngày là đủ.
- **Miễn phí** để test thị trường, chưa thu tiền. Cần hạn mức mềm (số dashboard, số nguồn, tần suất đồng bộ) và analytics.

## Quyết định thiết kế (đã chốt)

1. **Canvas tự do**: mỗi widget lưu toạ độ tuyệt đối `x, y, w, h, rotation, z`. Có snap guide, nhóm, khoá, undo/redo.
2. **Layout mobile tự sinh** từ layout web bằng `deriveMobileLayout()` (xếp một cột, trên→dưới, trái→phải). Người dùng chỉnh sau qua `widget.mobile.{order,hidden,height}`.
3. **Dashboard = một file JSON** theo `@dashboard/schema`, lưu ở cột `dashboards.doc` (jsonb). Mọi thứ khác (template, versioning, import/export, AI) dựa vào đó.
4. **Google Sheets**: đăng nhập Google + **Picker** với scope `drive.file` (không nhạy cảm, tránh phải xét duyệt app). Sheets không có webhook đáng tin, nên server **đồng bộ định kỳ (≥15 phút)** vào bảng `source_rows`. Chart truy vấn bản sao, không gọi Google mỗi lần xem.
5. **Chart: Apache ECharts** (chạy trên web; mobile render trong WebView để dùng lại code).
6. **Cảnh báo/push**: sau mỗi lần đồng bộ, kiểm tra `alert_rules`, gửi push qua Expo Push (FCM/APNs).

## Công nghệ

| Lớp | Công nghệ |
|---|---|
| Monorepo | npm workspaces (có thể chuyển pnpm + Turborepo sau) |
| Web | Next.js 15 (App Router), React 19, TypeScript, CSS thuần (CSS Modules) |
| Mobile | React Native + Expo SDK 58 (khung `apps/mobile` đã tạo, mới có màn kiểm tra kết nối) |
| Backend | Supabase: Auth, Postgres + RLS, Realtime, Edge Functions |
| Chart | Apache ECharts 5 (render SVG để nét khi zoom canvas), import theo module để nhẹ bundle |
| Query nhanh | DuckDB-WASM / aggregate phía server (chưa làm) |
| Canvas editor | Tự viết bằng Pointer Events (không dùng lưới), Zustand cho state + undo/redo |
| Test | Vitest |
| Analytics | PostHog (chưa gắn) |

## Cấu trúc thư mục

Ký hiệu: ✅ đã có · 🚧 dự kiến, chưa làm.

```
Dashboard/
├─ CLAUDE.md                         ✅ file này
├─ package.json                      ✅ npm workspaces + script gốc
├─ .gitignore                        ✅
│
├─ apps/
│  ├─ web/                           ✅ Next.js 15
│  │  ├─ package.json, tsconfig.json, next.config.mjs     ✅
│  │  └─ src/
│  │     ├─ app/
│  │     │  ├─ layout.tsx, globals.css, icon.svg          ✅
│  │     │  ├─ page.tsx                                   ✅ trang chủ (lãi từng đơn, công cụ Thử thay đổi trong hero)
│  │     │  ├─ editor/page.tsx, editor/[id]/page.tsx      ✅ EDITOR canvas tự do (cần đăng nhập, lưu Supabase)
│  │     │  ├─ login/, signup/                            🚧 (trang chủ có link "Đăng nhập", hiện 404)
│  │     │  ├─ (app)/dashboards/ …                        🚧 danh sách, trang xem, quản lý nguồn Sheets
│  │     │  ├─ privacy/, terms/                           ✅ Chính sách quyền riêng tư, Điều khoản (công khai)
│  │     │  ├─ share/[token]/page.tsx                     🚧 xem công khai qua link
│  │     │  └─ api/                                       🚧 route handlers (OAuth callback, ...)
│  │     ├─ components/
│  │     │  └─ editor/                                    ✅
│  │     │     ├─ EditorApp.tsx        khung, phím tắt, tự lưu localStorage
│  │     │     ├─ Canvas.tsx           kéo/resize/xoay, snap guide, marquee, zoom/pan
│  │     │     ├─ SelectionOverlay.tsx khung chọn + handle (kích thước cố định theo zoom)
│  │     │     ├─ WidgetContent.tsx    chart (ECharts SVG), KPI, bảng, text, ảnh
│  │     │     ├─ TopBar.tsx           undo/redo, zoom, xem trước, xuất/nhập JSON
│  │     │     ├─ LeftPanel.tsx        thêm widget, lớp (khoá/ẩn), trường dữ liệu
│  │     │     ├─ PropertyPanel.tsx    vị trí/kích thước, dữ liệu, khung, căn, thứ tự lớp
│  │     │     ├─ MobilePreview.tsx    xem trước layout mobile tự sinh
│  │     │     ├─ fields.tsx           ô nhập + icon dùng chung
│  │     │     └─ editor.module.css
│  │     └─ lib/
│  │        ├─ site.ts                                    ✅ tên/tagline
│  │        ├─ orders/                                    ✅ file đơn hàng Excel/CSV → bảng cột chuẩn (xem mục "File đơn hàng")
│  │        └─ editor/                                    ✅
│  │           ├─ geometry.ts (+ .test.ts)   hình học: xoay, resize đúng khi xoay, snap
│  │           ├─ store.ts                   Zustand: doc, selection, undo/redo, gesture, view
│  │           ├─ defaults.ts                factory widget + dashboard mẫu
│  │           ├─ sample-data.ts             dữ liệu mẫu + getRows() (điểm truy cập dữ liệu duy nhất)
│  │           └─ io.ts                      localStorage, xuất/nhập JSON
│  │        └─ supabase/                                  🚧 client (browser/server)
│  │
│  └─ mobile/                        🚧 Expo (khung ✅: App.tsx, scripts/show-link.mjs; còn lại chỉ xem, filter, bình luận, push)
│     └─ src/ screens/ (DashboardList, DashboardView, Comments), components/ChartWebView, lib/push
│
├─ packages/
│  ├─ schema/                        ✅ dùng chung web + mobile
│  │  └─ src/
│  │     ├─ dashboard.ts             ✅ Zod schema + type (Dashboard, Widget, DataSource, Filter, ...)
│  │     ├─ mobileLayout.ts          ✅ deriveMobileLayout() (theo loại widget)
│  │     ├─ mobileLayout.test.ts     ✅
│  │     └─ index.ts                 ✅
│  └─ chart-engine/                  ✅ dùng chung web + mobile, không phụ thuộc echarts
│     └─ src/
│        ├─ aggregate.ts             ✅ nhóm theo dimension, sum/avg/count/min/max/count_distinct
│        ├─ option.ts                ✅ config widget + dữ liệu → option ECharts (bar/line/area/pie)
│        ├─ format.ts                ✅ formatNumber, formatCompact
│        └─ chart-engine.test.ts     ✅
│
└─ supabase/
   ├─ migrations/0001_init.sql       ✅ bảng + RLS + realtime (CHƯA chạy trên Supabase thật)
   ├─ migrations/0002_google_auth.sql ✅ workspace tự tạo, google_credentials, cột data_sources
   ├─ migrations/0003_images.sql     ✅ bucket ảnh dashboard-images + policy theo user
   ├─ migrations/0004_dashboard_save.sql ✅ trigger updated_at, hạn mức 20 dashboard, giới hạn 2 MB
   ├─ migrations/0005_auto_sync.sql  ✅ chu kỳ tự cập nhật 120 phút, cột last_attempt_at
   ├─ migrations/0006_account_delete.sql ✅ khóa ngoại cho phép xóa tài khoản
   ├─ migrations/0007 … 0016            ✅ chia sẻ, bình luận, nguồn lớn, AI, báo cáo, cảnh báo, gói (xem các mục bên dưới)
   ├─ migrations/0017_product_costs.sql ✅ giá vốn theo SKU (trang Sản phẩm và giá vốn)
   ├─ migrations/0018_shopee_fee_estimate.sql ✅ ngành hàng + cài đặt ước tính phí sàn Shopee
   ├─ migrations/0019_ad_spend.sql   ✅ chi phí quảng cáo theo ngày và kênh (khung "Chi phí quảng cáo" ở trang Chi phí)
   ├─ migrations/0020_shipping_costs.sql ✅ phí ship shop chịu ước tính theo kênh (khung "Phí vận chuyển shop chịu" ở trang Chi phí)
   ├─ migrations/0021_multi_platform_fees.sql ✅ ước tính phí TikTok Shop (cài đặt + ngành hàng theo từng sàn) và phí sàn tự nhập cho Lazada/Tiki (khung "Phí sàn tự nhập" ở trang Chi phí)
   ├─ migrations/0023_ai_chats.sql   ✅ lịch sử chat của trang Hỏi AI (`ai_chats`, `ai_messages`)
   ├─ migrations/0024_dashboard_revisions.sql ✅ lịch sử phiên bản dashboard (`dashboard_revisions`, nút "Lịch sử" ở TopBar editor)
   ├─ migrations/0028_report_vertical.sql ✅ subdomain đặt báo cáo định kỳ theo workspace (cột `report_subscriptions.vertical`)
   ├─ migrations/0027_todo_actions.sql ✅ việc đã làm + đo kết quả trước/sau (`todo_actions`, tab "Đã làm" ở trang Việc cần làm)
   ├─ migrations/0041_instagram.sql   ✅ Instagram (Reels + ảnh) cho Đăng bài: social_posts.platform nhận thêm instagram (ĐÃ chạy trên Supabase "dashboard" 10/12/2026)
   ├─ migrations/0040_linkedin_images.sql ✅ LinkedIn + thư viện ảnh (cột `social_videos.kind`, nền tảng `linkedin`; ĐÃ chạy trên Supabase "dashboard" 09/12/2026)
   ├─ migrations/0038_video_subtitles.sql ✅ phụ đề video (dòng phụ đề + bản in phụ đề; CHƯA chạy trên Supabase thật, chạy SAU 0037)
   ├─ migrations/0036_social_publisher.sql ✅ Đăng bài 3 nền tảng (video, bài đăng, key AI của người dùng, bucket `social-videos`, nâng giới hạn kết nối OAuth lên 20; CHƯA chạy trên Supabase thật)
   ├─ migrations/0022_order_sheets.sql ✅ Google Sheet làm nguồn ĐƠN HÀNG cho các trang lãi (bảng `order_sheets`; nút "Nối Google Sheet đơn hàng" ở trang Nguồn dữ liệu)
   └─ functions/                     🚧 Edge Functions
      ├─ sync-sheets/                🚧 đồng bộ Google Sheets theo lịch
      ├─ evaluate-alerts/            🚧 kiểm tra ngưỡng, gửi push
      └─ share-dashboard/            🚧 trả dashboard công khai theo share_token
```

## Tài liệu theo mảng (docs/claude/)

Chi tiết từng tính năng nằm ở `docs/claude/`. **Chỉ đọc file của mảng đang làm**, không cần đọc hết. Sửa tính năng thì cập nhật đúng file đó (không dồn lại vào CLAUDE.md).

- `docs/claude/editor.md`: Editor canvas, widget, chart, bộ lọc, trang, lưu dashboard
- `docs/claude/ai.md`: AI: chat trong editor, trang Hỏi AI, nhà cung cấp (Groq/Anthropic), hạn mức AI
- `docs/claude/sharing.md`: Chia sẻ, nhúng iframe, mời theo email, bình luận
- `docs/claude/i18n.md`: Chuyển ngữ Việt ↔ Anh
- `docs/claude/data-sources.md`: Đăng nhập Google, Google Sheets, nguồn dữ liệu lớn (gộp ở server)
- `docs/claude/shell-ui.md`: Thương hiệu, khung app sau đăng nhập (thanh bên, thanh trên, tìm kiếm, khung chat), các trang quản trị
- `docs/claude/templates.md`: Mẫu dashboard theo ngành, xuất mẫu, ảnh xem trước
- `docs/claude/notify.md`: Báo cáo định kỳ, cảnh báo, email, Telegram, app_config
- `docs/claude/plans.md`: Gói Miễn phí/Trả phí, hạn mức, giá, đợt dùng thử
- `docs/claude/verticals.md`: Subdomain ecom/ad/social/digital, YouTube, Việc cần làm, trang Phân tích /insights
- `docs/claude/publish.md`: Đăng bài: Facebook, YouTube, TikTok, LinkedIn, Instagram; thư viện video/ảnh
- `docs/claude/mobile.md`: App mobile Expo
- `docs/claude/orders.md`: File đơn hàng Excel/CSV, nguồn Đơn hàng đa kênh, Google Sheet đơn hàng
- `docs/claude/profit.md`: Lãi từng đơn: công thức, giá vốn, phí sàn, quảng cáo, ship, mô phỏng, việc đã làm
- `docs/claude/landing-legal.md`: Trang chủ (công cụ Thử thay đổi), SEO, trang pháp lý /privacy /terms

## Database (supabase/migrations/0001_init.sql)

`workspaces`, `workspace_members` (owner/editor/viewer), `dashboards` (cột `doc` jsonb), `data_sources`, `source_rows`, `comments`, `alert_rules`, `push_devices`. Tất cả bật RLS. `source_rows` chỉ ghi bằng service role (job đồng bộ). `comments` và `dashboards` bật realtime.

Link công khai (`dashboards.share_token`) chưa có policy cho người chưa đăng nhập: làm qua Edge Function `share-dashboard`, không mở quyền đọc cả bảng.

## Lệnh thường dùng

Chạy ở thư mục gốc:

```bash
npm install                 # cài toàn bộ workspace
npm run dev:web             # chạy web ở http://localhost:3000 (editor: /editor)
npm run build:web           # build production
npm run typecheck           # typecheck schema + chart-engine + web
npm run dev:mobile          # Expo, in link exp://IP:8081 (đã copy clipboard)
npm run dev:mobile:tunnel   # Expo qua tunnel (khác mạng Wi-Fi/firewall chặn)
npm run mobile:login        # đăng nhập Expo để dự án hiện trong Expo Go
npm test                    # test schema + chart-engine + hình học editor
```

## Deploy lên Hostinger

- **Cần gói có Node.js** (Business hoặc Cloud, mục "Node.js Web App"). Gói shared cũ không chạy được Next.js server.
- Thiết lập: Build command `npm run build:web`, Start command `npm run start -w @dashboard/web`, Node 20+ trở lên. Build **từ thư mục gốc repo** vì web phụ thuộc `packages/schema` trong workspace.
- Biến môi trường (khi có Supabase): `CRON_SECRET` (bộ hẹn giờ gọi `/api/cron/sync`), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`. `SUPABASE_SERVICE_ROLE_KEY` chỉ dùng phía server/Edge Function, **không bao giờ** đưa lên client.
- Nếu chỉ có hosting tĩnh: `NEXT_OUTPUT=export npm run build:web` (thư mục `apps/web/out`). Bản này chỉ phù hợp trang giới thiệu, không có API route/SSR.

## Quy ước

- TypeScript strict. Package nội bộ import qua `@dashboard/schema` (được `transpilePackages`).
- Mọi thay đổi cấu trúc dashboard JSON phải đổi `SCHEMA_VERSION` nếu không tương thích, và có bước migrate.
- Giao diện tiếng Việt (`lang="vi"`).
- **Giao diện SÁNG** (đổi từ tối sang sáng theo ảnh thiết kế các trang Lãi từng đơn): token chung ở `app/globals.css` (`--bg #f4f5fa` nền trang, thẻ nền trắng `#ffffff` + bóng nhẹ, `--text #14162b`, `--muted #5d6782`, `--line` mực mờ, `--green #059669`, `--amber #d97706` đậm hơn cho nền trắng), editor có bộ riêng ở `.app` (`editor.module.css`: `--bg #eef0f6` quanh canvas, `--panel #fff`, `--panel-2 #f5f6fa`). Thanh bên của `AppShell` CỐ Ý giữ nền xanh đậm `#1b1e3f` bằng cách đặt lại `--text/--muted/--line` trong `.side`; mục đang chọn là nút tím gradient chữ trắng. Màu mờ phủ lên nền dùng `rgba(20, 22, 43, a)` (mực thương hiệu), KHÔNG dùng `rgba(255,255,255,a)` như hồi giao diện tối. Chữ trắng chỉ dùng trên nền màu nhấn/gradient. `select` đặt `color-scheme: light`. Chưa có chế độ tối/nút đổi giao diện. Chủ đề của từng DASHBOARD (sáng/tối) vẫn do người dùng chọn, không liên quan giao diện app; biểu đồ trong khung chat AI (`StaticChart`) dùng chủ đề sáng.
- **KHÔNG BAO GIỜ dùng `alert` / `confirm` / `prompt` của trình duyệt** (người dùng đã yêu cầu rõ). Mọi chỗ cần hỏi, xác nhận, nhập tên hay báo lỗi dùng `useDialog()` (`components/ui/DialogProvider.tsx`, đã bọc ở `app/layout.tsx`): `await dialog.confirm({ title, message, confirmText, tone: "danger" })`, `dialog.prompt({ label, defaultValue, validate })`, `dialog.alert(...)`. Hộp thoại xóa/nguy hiểm dùng `tone: "danger"` (nút Hủy được chọn sẵn). Hỏi TRƯỚC khi vào hàm bật lớp phủ "Đang xử lý" (ví dụ `run()`), kẻo lớp phủ che hộp thoại. Test `lib/dialog-rule.test.ts` quét mã nguồn và fail nếu còn dùng hàm của trình duyệt. Ngoại lệ không tránh được: chữ cảnh báo `beforeunload` khi rời trang chưa lưu (trình duyệt không cho tùy biến).
- Hiệu năng: không kéo toàn bộ dữ liệu về trình duyệt; aggregate trước rồi trả kết quả đã gộp.
- Bảo mật: cô lập dữ liệu theo workspace bằng RLS; thông tin truy cập nguồn dữ liệu của khách phải mã hoá.

## Lộ trình

1. ✅ Schema dùng chung, layout mobile tự sinh, migration Supabase
2. ✅ Khung Next.js + trang chủ
3. ✅ Editor canvas tự do (kéo, resize, xoay, snap, undo/redo) + ECharts với dữ liệu mẫu
4. ✅ Đăng nhập Supabase (Google), lưu/tải dashboard (cần chạy thử với Supabase thật)
5. 🚧 Kết nối Google Sheets (Picker + đồng bộ)
6. 🚧 Filter, cross-filter, theme, chia sẻ link, bình luận
7. 🚧 Mobile app Expo: xem, filter, bình luận, push
8. 🚧 Cảnh báo ngưỡng, analytics, hạn mức miễn phí
