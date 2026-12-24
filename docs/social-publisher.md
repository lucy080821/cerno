# Đăng bài 3 nền tảng (Facebook Reels, YouTube Shorts, TikTok) cho subdomain social.cerno.cloud

Kế hoạch triển khai cho Claude Code. Đặt file này ở `docs/social-publisher.md` trong repo `lucy080821/cerno`.
Đọc kèm `CLAUDE.md` (quy ước chung) trước khi bắt đầu. Đây là tính năng MỚI của subdomain `social`, không phải app riêng.

---

## 0. Câu lệnh mở đầu dán vào Claude Code

> Đọc `docs/social-publisher.md` và `CLAUDE.md`. Làm lần lượt từng Giai đoạn trong mục 9, mỗi giai đoạn xong thì chạy
> `npm run typecheck` và `npm test`, sửa hết lỗi rồi mới sang giai đoạn sau. Không push lên `main` khi chưa hỏi tôi.
> Migration chỉ viết file SQL, không tự chạy trên Supabase thật.

---

## 1. Yêu cầu đã chốt với chủ dự án

| Mục | Quyết định |
|---|---|
| Tính năng | 1 nút đăng cùng lúc Facebook Reels + YouTube Shorts + TikTok; hẹn giờ đăng; quản lý video và nội dung |
| Nền tảng app | Web app, nằm trong Cerno, ở subdomain `social.cerno.cloud` (KHÔNG làm desktop app, đúng quy ước CLAUDE.md) |
| Hosting | Hostinger (website Node.js `cerno.cloud`, 4 subdomain dùng chung một website) |
| Kết nối API | TỰ làm và tự nộp duyệt (audit) từng nền tảng, không dùng dịch vụ trung gian |
| Số lượng | Tối thiểu 1 video/ngày (≈ 3 bài/ngày trên 3 nền tảng) |
| Nội dung | Video đã hoàn chỉnh (không cắt/chỉnh trong app). MỖI nền tảng một caption riêng |
| AI viết caption | Có. Người dùng TỰ gắn API key của họ (Claude, OpenAI, hoặc endpoint chuẩn OpenAI như Ollama/Qwen tự host) |
| Số liệu | Có. Kéo view/like/comment của từng bài về sau khi đăng |
| Đối tượng | Chủ dự án dùng trước, sau mở cho người dùng Cerno khác (nên thiết kế theo workspace, RLS như phần còn lại) |

---

## 2. Giới hạn API phải biết trước (đã tra tài liệu chính thức, 12/2026)

**TikTok (Content Posting API, Direct Post)**
- App CHƯA qua audit: mọi bài đăng bị ép chế độ riêng tư (`SELF_ONLY`). Tối đa 5 người dùng đăng trong 24 giờ, và tài khoản phải đang để riêng tư lúc đăng. Đăng lên tài khoản công khai trả lỗi `unaudited_client_can_only_post_to_private_accounts`.
- Mỗi tài khoản đăng được khoảng 15 bài/ngày qua Direct Post (dùng chung cho mọi app).
- Chỉ được gửi nội dung lên TikTok SAU KHI người dùng đồng ý rõ ràng. Audit kiểm tra cả giao diện đăng bài (xem mục 6.3).
- Duyệt app mất từ vài ngày đến khoảng 2 tuần.
- Tài liệu: https://developers.tiktok.com/doc/content-sharing-guidelines , https://developers.tiktok.com/doc/content-posting-api-reference-direct-post

**YouTube (Data API v3, `videos.insert`)**
- Project Google CHƯA được xác minh (tạo sau 28/7/2020): video upload qua API bị ép riêng tư.
- Hạn mức mặc định: 100 lượt `videos.insert`/ngày + 10.000 đơn vị/ngày cho các API khác. Muốn thêm phải qua audit.
- Quyền `youtube.upload` là quyền nhạy cảm: phải xác minh app trên Google trước khi mở cho người ngoài danh sách test.
- Tài liệu: https://developers.google.com/youtube/v3/docs/videos/insert , https://developers.google.com/youtube/v3/guides/quota_and_compliance_audits

**Facebook (Graph API, Reels Publishing API)**
- Chỉ đăng được lên Fanpage, KHÔNG đăng lên trang cá nhân.
- Tối đa 30 Reels đăng qua API trong 24 giờ (giới hạn trên `POST /{page_id}/video_reels`).
- Quy trình 3 bước: khởi tạo phiên (`upload_phase=start`) → upload file → kết thúc + xuất bản (`upload_phase=finish`, `video_state=PUBLISHED`).
- Cần Page access token của người có quyền tạo nội dung trên Page. Cần App Review cho các quyền ở mục 5.2.
- Tài liệu: https://developers.facebook.com/docs/video-api/guides/reels-publishing

**Hệ quả cho thiết kế**
- Trong lúc chờ duyệt, app vẫn đăng được nhưng TikTok/YouTube ra riêng tư. Giao diện phải nói rõ điều này và cho người dùng tự bật công khai trên app nền tảng.
- 1 video/ngày còn rất xa mọi giới hạn.
- **Cần kiểm lại bằng tài liệu mới nhất khi làm** (dễ đổi): thời lượng tối đa của Reels qua API, của Shorts, quy cách video (9:16, codec, dung lượng) của từng nền tảng; kích thước chunk TikTok.

---

## 3. Những gì Cerno đã có sẵn (dùng lại, đừng viết lại)

- **Lớp OAuth dùng chung** `apps/web/src/lib/oauth/`: `types.ts` (`OAuthProvider`), `registry.ts`, `store.ts` (`saveConnection`, `getAccessToken` tự làm mới token, `deleteConnection`), `state.ts` (state ký HMAC + `safeReturn`), `google.ts` (provider `google_youtube`, chỉ đọc), `tiktok-shop.ts`. Route `api/oauth/[provider]/start|callback`, `api/oauth/connections`. Bảng `oauth_connections` (migration 0030, token mã hoá AES-256-GCM, tối đa 10 kết nối/workspace).
- **Mã hoá**: `lib/server/crypto.ts` (`encrypt`/`decrypt`, khoá `TOKEN_ENCRYPTION_KEY`).
- **Cấu hình server trong DB**: `app_config` + `ensureRuntimeConfig()` (Hostinger hay giữ biến môi trường cũ; đặt khoá mới bằng SQL, xem CLAUDE.md).
- **Cron**: Hostinger hiện CHỈ gọi `POST /api/cron/reports` mỗi 30 phút (`0,30 * * * *`), bảo vệ bằng `Authorization: Bearer <CRON_SECRET>`.
- **Xác thực route**: `requireEditor()` ở `lib/orders/request.ts`; chặn Origin lạ bằng `sameOrigin` (`lib/account-utils`); `createAdminClient()` cho service role.
- **Khung trang**: nhóm `app/(app)/`, `AppShell`, menu `lib/shell/nav.ts` (`VERTICAL_NAV.social`), `requestVertical` đọc subdomain ở API.
- **Đã có kết nối YouTube Analytics** (đọc số liệu kênh): dùng lại cho phần số liệu YouTube.
- **Hộp thoại**: `useDialog()` (KHÔNG dùng `alert/confirm/prompt` của trình duyệt, có test quét).
- **i18n**: mọi chữ tiếng Việt mới trên giao diện phải có bản dịch trong `lib/i18n/en/*.ts`, nếu không `lib/i18n/coverage.test.ts` fail.
- **Giao diện sáng**, CSS Modules, token màu ở `app/globals.css`.

---

## 4. Database: migration `supabase/migrations/0036_social_publisher.sql`

(Kiểm số migration cuối cùng hiện có, hiện là 0035, rồi đặt số tiếp theo.)

### 4.1 Bảng `social_videos` (thư viện video)
- `id uuid pk`, `workspace_id` → `workspaces` (cascade), `created_by` → `auth.users` (set null)
- `title text` (tên nội bộ, ≤ 200), `note text` (≤ 2000), `tags text[]`
- `storage_path text` (đường dẫn trong bucket), `size_bytes bigint`, `mime text`, `duration_sec numeric`, `width int`, `height int`
- `thumbnail_path text` (tuỳ chọn), `status text` check in (`uploading`,`ready`,`failed`), `created_at`, `updated_at`
- Giới hạn: tối đa N video/workspace (trigger, ví dụ 500), dung lượng mỗi file theo `lib/limits.ts`

### 4.2 Bảng `social_posts` (mỗi video × mỗi nền tảng = 1 dòng)
- `id uuid pk`, `workspace_id`, `video_id` → `social_videos` (cascade), `created_by`
- `platform text` check in (`facebook`,`youtube`,`tiktok`), `connection_id` → `oauth_connections` (set null)
- Nội dung riêng từng nền tảng: `title text` (YouTube ≤ 100), `caption text` (mô tả/caption), `hashtags text[]`
- Tuỳ chọn riêng: `options jsonb` (YouTube: `privacy`, `categoryId`, `madeForKids`, `tags`; TikTok: `privacy_level`, `disable_comment`, `disable_duet`, `disable_stitch`, `brand_content_toggle`, `brand_organic_toggle`; Facebook: không có)
- Lịch: `scheduled_at timestamptz` (null = nháp), `status text` check in (`draft`,`scheduled`,`publishing`,`processing`,`published`,`failed`,`canceled`)
- Kết quả: `remote_id text` (id video/publish_id phía nền tảng), `remote_url text`, `published_at`, `attempts int default 0`, `next_attempt_at`, `lease_until timestamptz`, `last_error text`
- Số liệu: `stats jsonb` (`views`, `likes`, `comments`, `shares`), `stats_at timestamptz`
- `unique (video_id, platform)` (mỗi video đăng 1 lần mỗi nền tảng; muốn đăng lại thì tạo video mới hoặc huỷ bản cũ)
- Index: `(status, scheduled_at)`, `(status, next_attempt_at)`

### 4.3 Bảng `ai_user_keys` (API key AI của người dùng)
- `id`, `workspace_id`, `user_id`, `provider text` check in (`anthropic`,`openai`,`openai_compatible`)
- `base_url text` (chỉ `openai_compatible`), `model text`, `key_enc text` (mã hoá bằng `encrypt`), `label text`, `created_at`, `updated_at`
- `unique (user_id, provider)`. Client chỉ SELECT được cột không bí mật (column grant như `oauth_connections`), ghi chỉ service role.

### 4.4 RLS
- `social_videos`, `social_posts`: thành viên workspace đọc (`is_member`), owner/editor thêm/sửa/xoá (`can_edit`, xem các migration cũ dùng hàm nào).
- Cột trạng thái đăng (`status` khi đang `publishing`, `remote_*`, `attempts`, `lease_until`, `stats*`, `last_error`) chỉ service role ghi: dùng column grant (giống `report_subscriptions` ở 0012). Người dùng chỉ ghi các cột nội dung + `scheduled_at` + chuyển `draft↔scheduled↔canceled`.
- `ai_user_keys`: chỉ chính `user_id` đọc dòng của mình.

### 4.5 RPC `claim_due_posts(p_limit int)` (chỉ service role)
- Chọn dòng `status = 'scheduled' and scheduled_at <= now()` HOẶC `status = 'failed' and next_attempt_at <= now() and attempts < 3`, `FOR UPDATE SKIP LOCKED`, đặt `status='publishing'`, `lease_until = now() + 20 min`, `attempts = attempts + 1`, trả về dòng. (Cùng ý tưởng với `claim_due_reports` ở 0012.)
- Dòng `publishing` quá `lease_until` (tiến trình chết giữa chừng) được coi là lỗi tạm và nhận lại.

### 4.6 Storage
- Bucket RIÊNG TƯ `social-videos`, thư mục `<workspace_id>/<video_id>.<ext>`. Policy: thành viên workspace đọc, owner/editor ghi/xoá đúng thư mục workspace của mình.
- **Kiểm lại**: giới hạn dung lượng mỗi file của gói Supabase đang dùng (gói Free thường 50 MB/file) và tổng dung lượng. Video ngắn 1080p 60 giây thường 20–80 MB. Nếu vượt, phương án B: lưu trên ổ đĩa Hostinger NGOÀI thư mục deploy (deploy ghi đè thư mục app), phục vụ qua route có kiểm quyền. Hỏi chủ dự án trước khi chọn phương án B.
- Upload từ trình duyệt thẳng lên Storage bằng signed upload URL (`createSignedUploadUrl`) để file lớn không đi qua Next.js. Sau upload gọi API xác nhận để server đọc metadata (thời lượng, kích thước khung hình).
- Xoá video: xoá file Storage + dòng DB (Storage không tự cascade). Khi xoá tài khoản (`/api/account/delete`) cũng xoá thư mục của workspace.

---

## 5. OAuth: 3 provider mới trong `lib/oauth/`

Thêm vào `registry.ts`. Thêm `/publish` vào `RETURN_ALLOWED` của `state.ts`. Redirect URI luôn ở tên miền chính: `https://cerno.cloud/api/oauth/<provider>/callback`.

### 5.1 `google_youtube_publish` (file mới, dùng lại `tokenCall` của `google.ts`, tách ra hàm dùng chung)
- Scopes: `https://www.googleapis.com/auth/youtube.upload` + `https://www.googleapis.com/auth/youtube.readonly` (để `identify` kênh và kéo số liệu).
- Tách riêng khỏi `google_youtube` (Analytics) để người chỉ cần số liệu không bị xin quyền upload.
- `identify`: như `google.ts` (channels?mine=true).

### 5.2 `facebook_pages` (file mới `facebook.ts`)
- Facebook Login for Business / OAuth dialog `https://www.facebook.com/<version>/dialog/oauth`.
- Quyền: `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `publish_video` (kiểm lại danh sách tối thiểu cho Reels trong tài liệu mới nhất; `read_insights` nếu cần số liệu).
- Đổi code → user token ngắn hạn → đổi sang token dài hạn (`grant_type=fb_exchange_token`) → `GET /me/accounts` lấy danh sách Page + Page access token.
- **Mỗi Page là một kết nối** (`account_id` = page id). Callback có nhiều Page: lưu tất cả Page người dùng cấp quyền (vẫn giới hạn 10 kết nối/workspace), hoặc thêm bước chọn Page. Page token lấy từ user token dài hạn không hết hạn; lưu Page token vào `access_token_enc`, user token dài hạn vào `refresh_token_enc`. `refresh` của provider: gọi lại `/me/accounts` bằng user token để lấy Page token mới; user token hỏng → `OAuthError("revoked")`.
- Cấu hình: `META_APP_ID`, `META_APP_SECRET`, `META_GRAPH_VERSION` (vd `v25.0`).
- Lưu ý `saveConnection` hiện lưu một tài khoản mỗi lần: cần thêm hàm lưu nhiều tài khoản hoặc gọi nhiều lần.

### 5.3 `tiktok` (file mới `tiktok.ts`, KHÁC `tiktok_shop`)
- Login Kit v2: authorize `https://www.tiktok.com/v2/auth/authorize/` (tham số `client_key`, `scope`, `response_type=code`, `redirect_uri`, `state`; có thể cần PKCE, kiểm tài liệu), token `https://open.tiktokapis.com/v2/oauth/token/`.
- Scopes: `user.info.basic`, `video.publish` (Direct Post). `video.list` (số liệu) thuộc Display API, chưa xin vì app chưa có sản phẩm này.
- Access token hết hạn sau khoảng 24 giờ, refresh token dài hạn và có thể xoay vòng (lưu token mới, `store.ts` đã xử lý).
- `identify`: `GET /v2/user/info/?fields=open_id,display_name,avatar_url`.
- Cấu hình: `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`.

### 5.4 Test
- `oauth.test.ts`: thêm test cho 3 provider với fetch giả (authorizeUrl đúng tham số, exchange/refresh parse đúng, lỗi thu hồi → `revoked`, thiếu quyền → `missing_scope`).

---

## 6. Bộ đăng bài: `apps/web/src/lib/publish/`

Mỗi nền tảng một file, cùng một giao diện để `run-due.ts` gọi giống nhau:

```ts
interface Publisher {
  platform: "facebook" | "youtube" | "tiktok";
  publish(args: { post: PostRow; video: VideoRow; accessToken: string; file: VideoSource; f?: typeof fetch }): Promise<PublishResult>;
  // Một số nền tảng xử lý video bất đồng bộ: kiểm lại trạng thái
  checkStatus?(args: { post: PostRow; accessToken: string; f?: typeof fetch }): Promise<PublishResult>;
  fetchStats?(args: { post: PostRow; accessToken: string; f?: typeof fetch }): Promise<PostStats | null>;
}
type PublishResult =
  | { state: "published"; remoteId: string; url?: string }
  | { state: "processing"; remoteId: string }      // đã gửi, chờ nền tảng xử lý
  | { state: "failed"; retryable: boolean; message: string };
```
`VideoSource` cung cấp: signed URL tạm (15–60 phút) + hàm đọc luồng byte theo khoảng (range) từ Storage.

### 6.1 `youtube.ts`
- Resumable upload: `POST https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status` với metadata (`snippet.title`, `snippet.description`, `snippet.tags`, `snippet.categoryId`, `status.privacyStatus`, `status.selfDeclaredMadeForKids`) → nhận `Location` → `PUT` file theo từng đoạn (vd 8 MB, `Content-Range`) → nhận id video.
- Shorts: video dọc, dưới giới hạn thời lượng Shorts hiện hành (kiểm lại); có thể thêm `#Shorts` vào tiêu đề/mô tả (tuỳ chọn, không bắt buộc).
- Lỗi 401 → làm mới token 1 lần; `quotaExceeded`/403 hạn mức → `retryable: true` với `next_attempt_at` sang ngày mới (giờ Thái Bình Dương reset quota); 400 metadata sai → không thử lại.
- Project chưa xác minh: video ra riêng tư dù chọn công khai. Ghi chú vào `last_error`/giao diện thay vì coi là lỗi.

### 6.2 `facebook.ts`
- `POST https://graph.facebook.com/<v>/<page_id>/video_reels?upload_phase=start` → `video_id`, `upload_url`.
- Upload: ưu tiên header `file_url: <signed URL>` tới `https://rupload.facebook.com/video-upload/<v>/<video_id>` (Meta tự tải file, server Cerno không phải stream). Phương án dự phòng: gửi byte (`offset`, `file_size`).
- `POST .../video_reels?upload_phase=finish&video_id=..&video_state=PUBLISHED&description=<caption>`.
- Kiểm trạng thái: `GET /<video_id>?fields=status` cho tới khi `video_status`/`publishing_phase` hoàn tất → `processing` rồi `published`.
- Lỗi giới hạn 30 Reels/24 giờ → thử lại sau.

### 6.3 `tiktok.ts`
- Trước khi đăng: `POST https://open.tiktokapis.com/v2/post/publish/creator_info/query/` → `privacy_level_options`, `max_video_post_duration_sec`, cờ tắt comment/duet/stitch. Kiểm thời lượng video ≤ giới hạn; `privacy_level` phải là một giá trị trong danh sách (app chưa audit thì chỉ `SELF_ONLY`).
- `POST /v2/post/publish/video/init/` với `post_info` (`title` = caption + hashtag, `privacy_level`, `disable_comment`, `disable_duet`, `disable_stitch`, `brand_content_toggle`, `brand_organic_toggle`) và `source_info`:
  - `FILE_UPLOAD`: `video_size`, `chunk_size`, `total_chunk_count` → `PUT upload_url` từng chunk (`Content-Range`). Kiểm quy tắc chunk trong tài liệu (khoảng 5–64 MB, chunk cuối có thể lớn hơn).
  - `PULL_FROM_URL` cần xác minh quyền sở hữu tên miền trên TikTok; `https://cerno.cloud/` ĐÃ xác minh cho Production (23/12/2026) nên video và ảnh đều đi bằng `PULL_FROM_URL` qua proxy `/api/publish/media/<mã>`; `FILE_UPLOAD` chỉ còn dùng khi site không có địa chỉ https.
- Theo dõi: `POST /v2/post/publish/status/fetch/` với `publish_id` → `PROCESSING_UPLOAD` / `PROCESSING_DOWNLOAD` / `PUBLISH_COMPLETE` / `FAILED`.
- **Yêu cầu giao diện để qua audit** (đọc lại https://developers.tiktok.com/doc/content-sharing-guidelines khi làm): hiện tên + avatar tài khoản TikTok sẽ đăng; người dùng TỰ chọn quyền xem từ `privacy_level_options` (không đặt sẵn); tuỳ chọn cho phép comment/duet/stitch (tắt sẵn nếu tài khoản tắt); công tắc khai báo nội dung thương mại (hàng của mình / quảng cáo đối tác) kèm câu đồng ý theo chính sách; câu đồng ý rõ ràng trước khi đăng; thông báo việc xử lý có thể mất vài phút. Hẹn giờ cũng phải lấy được sự đồng ý này lúc lên lịch.

### 6.4 `run-due.ts` (lõi chạy theo lịch, viết thuần + phụ thuộc truyền vào để test)
- `runDuePosts(deps)`: `claim_due_posts(10)` → với từng bài: `getAccessToken(connection_id)` → `publisher.publish` → ghi kết quả bằng service role.
- Kết quả: `published` → `status='published'`, `remote_id`, `remote_url`, `published_at`; `processing` → `status='processing'` (lượt cron sau gọi `checkStatus`); lỗi `retryable` → `status='failed'`, `next_attempt_at` = 5 phút, 30 phút, 2 giờ (tối đa 3 lần); lỗi không thử lại / token bị thu hồi → `failed` + `last_error` dễ hiểu ("Kết nối TikTok đã bị thu hồi, hãy kết nối lại").
- Một nền tảng lỗi KHÔNG ảnh hưởng 2 nền tảng còn lại (mỗi bài một dòng, xử lý độc lập, bọc try/catch từng bài).
- Xử lý TUẦN TỰ để không vượt RAM/băng thông của Hostinger; mỗi lượt có giới hạn thời gian (vd dừng nhận bài mới sau 4 phút vì `maxDuration` route là 300 giây).
- `checkProcessing(deps)`: bài `processing` → `checkStatus`.
- `syncPostStats(deps)`: bài `published` trong 30 ngày, mỗi bài tối đa 1 lần/giờ (nút "Cập nhật ngay" ở bảng Trạng thái: `POST /api/publish/posts/stats`, 1 lần/phút):
  - YouTube: `videos.list?part=statistics&id=...` (gộp tới 50 id/lượt, 1 đơn vị quota).
  - Facebook: `GET /<video_id>?fields=...` hoặc video insights (kiểm field hiện hành cho Reels).
  - TikTok: `POST /v2/video/query/` với `video_ids` (cần scope `video.list`).
- Không ghi token hay nội dung bài ra log.

### 6.5 Hẹn giờ
- Route mới `app/api/cron/publish/route.ts` (cùng cách xác thực `CRON_SECRET` như `/api/cron/reports`, gọi `ensureRuntimeConfig()`), chạy `runDuePosts` → `checkProcessing` → `syncPostStats`.
- **Thêm cron trên Hostinger gọi route này mỗi 5 phút** (hPanel → Cron Jobs): `curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://cerno.cloud/api/cron/publish`.
- Đồng thời gọi `runDuePosts` ở cuối `/api/cron/reports` (bọc try/catch) làm lưới an toàn nếu cron 5 phút bị tắt. Hai cron chạy chồng không đăng trùng nhờ `claim_due_posts` + `lease_until`.
- Giao diện ghi rõ: giờ đăng thực tế lệch tối đa ~5 phút. Giờ lưu UTC, hiển thị giờ Việt Nam.

### 6.6 Test (`lib/publish/*.test.ts`, fetch giả)
- Mỗi publisher: luồng thành công, token hết hạn, lỗi hạn mức, lỗi không thử lại, TikTok `privacy_level` không hợp lệ, thời lượng vượt giới hạn.
- `run-due`: một nền tảng lỗi không chặn nền tảng khác; thử lại đúng lịch; không đăng trùng khi hai lượt chạy chồng (giả lập claim).

---

## 7. AI viết caption bằng API key của người dùng

### 7.1 Server `lib/server/publish/caption-ai.ts`
- Đọc key từ `ai_user_keys` (service role, `decrypt`), gọi đúng nhà cung cấp:
  - `anthropic`: SDK `@anthropic-ai/sdk` (đã có trong `apps/web`), model người dùng chọn.
  - `openai`: `https://api.openai.com/v1/chat/completions`.
  - `openai_compatible`: `<base_url>/chat/completions` (Ollama, vLLM, LM Studio, Qwen tự host...).
- **Chống SSRF với `base_url`**: chỉ `https://` (cho `http://` nếu chủ dự án đồng ý), phân giải DNS rồi CHẶN IP nội bộ/loopback/link-local/metadata (127.0.0.0/8, 10/8, 172.16/12, 192.168/16, 169.254/16, ::1, fc00::/7), không theo redirect, giới hạn thời gian 30 giây và kích thước phản hồi. Máy RTX tự host phải mở ra Internet qua tên miền/tunnel có HTTPS.
- Lời nhắc cố định theo nền tảng, trả JSON (kiểm bằng zod):
  - YouTube: `title` (≤ 100 ký tự), `description`, `tags[]`
  - TikTok: `caption` (giới hạn ký tự của TikTok, kiểm lại) gồm hashtag
  - Facebook: `caption` kiểu Reels
- Đầu vào: tên video, ghi chú/mô tả người dùng nhập, ngôn ngữ, giọng văn mong muốn. Nội dung người dùng nhập là DỮ LIỆU (bọc thẻ, `defang` như `write-report.ts`).
- API `POST /api/publish/caption` (requireEditor, chặn Origin lạ, 20 lượt/phút/người). Chưa có key → 409 + hướng dẫn tới Cài đặt.
- Không dùng hạn mức AI của Cerno (`ai_usage`) vì tiền là của người dùng.

### 7.2 Cài đặt key
- `GET|PUT|DELETE /api/publish/ai-key` (PUT có nút "Thử kết nối": gọi một câu ngắn để kiểm key trước khi lưu). Không bao giờ trả key về trình duyệt, chỉ trả 4 ký tự cuối.

---

## 8. API + giao diện trang Đăng bài

### 8.1 API (`app/api/publish/`)
- `POST videos/upload-url` → signed upload URL + `video_id` (trạng thái `uploading`); `POST videos/[id]/complete` → kiểm file đã có, lưu metadata, `ready`.
- `GET videos` (phân trang, lọc theo tag/trạng thái), `PATCH|DELETE videos/[id]`.
- `GET posts?from=&to=` (cho lịch), `POST posts` (tạo 1–3 bài cho 1 video, mỗi bài caption riêng), `PATCH posts/[id]` (sửa nội dung/giờ khi còn `draft|scheduled|failed`), `POST posts/[id]/cancel`, `POST posts/[id]/retry`.
- `POST posts/publish-now` (nút "Đăng cả 3": tạo bài với `scheduled_at = now()` rồi gọi `runDuePosts` cho riêng các bài này, trả trạng thái từng nền tảng).
- `GET accounts` (các kết nối `facebook_pages`, `google_youtube_publish`, `tiktok` của workspace + với TikTok trả `creator_info` khi mở màn soạn bài).
- Mọi route: `requireEditor()`, chặn Origin lạ, zod, giới hạn tần suất, đọc subdomain bằng `requestVertical` nếu cần.

### 8.2 Trang `app/(app)/publish/page.tsx` (chỉ host social, host khác 404, giống `/insights`)
- **Thư viện**: lưới video (thumbnail, thời lượng, tag, các chấm trạng thái 3 nền tảng), kéo thả để upload (thanh tiến độ), lọc theo trạng thái/tag.
- **Soạn bài** (bấm một video): xem trước video; 3 tab Facebook / YouTube / TikTok, mỗi tab bật/tắt nền tảng + chọn tài khoản + caption riêng + nút "AI viết caption" + tuỳ chọn riêng (YouTube: quyền xem, danh mục, dành cho trẻ em; TikTok: toàn bộ yêu cầu ở mục 6.3); nút "Sao chép caption sang tab khác"; chọn giờ (một giờ chung hoặc riêng từng nền tảng); nút **"Đăng cả 3 ngay"** và **"Lên lịch"**.
- **Lịch**: xem tuần/tháng, mỗi ô là bài theo nền tảng; kéo thả để đổi giờ (chỉ bài `scheduled`).
- **Trạng thái và số liệu**: bảng bài đã đăng (link tới bài, view/like/comment từng nền tảng, lỗi + nút Thử lại).
- **Tài khoản**: thẻ kết nối Facebook Page / YouTube / TikTok (dùng `/api/oauth/<provider>/start?return=/publish`), cảnh báo "App chưa được duyệt: bài sẽ ở chế độ riêng tư" khi đúng.
- **Cài đặt AI**: chọn nhà cung cấp, model, base URL, API key, nút Thử kết nối.
- Dùng `useDialog()` cho mọi xác nhận (xoá video, huỷ bài). Giao diện sáng, CSS Modules.

### 8.3 Nối vào khung Cerno
- Menu social (`lib/shell/nav.ts`, `VERTICAL_NAV.social`): thêm mục "Đăng bài" (`key: "publish"`, `href: "/publish"`, icon mới nếu cần trong `NavIcon.tsx`). Cập nhật `nav.test.ts` (`PAGES` thêm `/publish`; mục này chỉ có ở social, xem cách `VERTICAL_ONLY` đang làm).
- `middleware.ts`: thêm `/publish` vào `PROTECTED` và `matcher`. `app/robots.ts`: chặn `/publish`.
- Ô tìm kiếm: thêm vào `VERTICAL_PAGE` (`lib/search/entries.ts`) với từ khoá không dấu ("dang bai", "len lich", "hen gio", "reels", "shorts", "tiktok").
- Bản dịch tiếng Anh: file mới `lib/i18n/en/publish.ts` và gắn vào từ điển. Chữ phía server gửi cho AI thêm vào `IGNORE_FILES` của test i18n nếu không hiển thị.
- Trang `/guide` của social (`lib/verticals/guide.ts`): thêm bước hướng dẫn đăng bài (sau cùng, không bắt buộc ngay).

### 8.4 Pháp lý (bắt buộc trước khi nộp duyệt)
- `/privacy`: thêm mục về đăng bài lên Facebook/YouTube/TikTok (dữ liệu nào lưu: video, caption, token mã hoá, số liệu bài đăng; video lưu ở Supabase Storage; xoá khi xoá video/tài khoản), API key AI của người dùng (mã hoá, chỉ dùng để gọi AI theo yêu cầu, gửi tên video + ghi chú cho nhà cung cấp AI người dùng chọn), các bên xử lý mới (Meta, TikTok, Google/YouTube API Services kèm link Điều khoản YouTube như mục 2.7 hiện có). Cập nhật `app/legal-pages.test.tsx` nếu cần.
- `/terms`: người dùng chịu trách nhiệm nội dung đăng, tuân thủ chính sách từng nền tảng.
- Cả ba nền tảng đều đòi link Privacy Policy + Terms + (Meta) hướng dẫn xoá dữ liệu: thêm trang/mục "Xoá dữ liệu" hoặc callback xoá dữ liệu của Meta nếu Meta yêu cầu.

---

## 9. Thứ tự làm (mỗi giai đoạn có tiêu chí xong)

**Giai đoạn 1: Nền móng**
- Migration 0036 (mục 4), `lib/limits.ts` thêm hằng số (dung lượng video, số video/workspace).
- Trang `/publish` với thư viện video: upload lên Storage, danh sách, xoá. Menu, middleware, robots, i18n.
- Xong khi: upload/xoá video chạy ở localhost với Supabase thật (sau khi chủ dự án chạy migration), test i18n + nav pass.

**Giai đoạn 2: Facebook Reels** (dễ nhất, chạy công khai được khi có quyền)
- Provider `facebook_pages`, publisher `facebook.ts`, `run-due.ts`, `api/cron/publish`, nút "Đăng ngay" cho riêng Facebook, màn soạn bài tab Facebook.
- Xong khi: đăng được một Reel thật lên Fanpage test (tài khoản admin của app, chế độ Development).

**Giai đoạn 3: YouTube Shorts**
- Provider `google_youtube_publish`, publisher `youtube.ts`, tab YouTube.
- Xong khi: đăng được video (ở chế độ riêng tư do chưa xác minh) và hiện link.

**Giai đoạn 4: TikTok**
- Provider `tiktok`, publisher `tiktok.ts`, tab TikTok đủ yêu cầu audit.
- Xong khi: đăng được video `SELF_ONLY` lên tài khoản TikTok riêng tư.

**Giai đoạn 5: Hẹn giờ + lịch**
- Lên lịch, cron 5 phút, thử lại, trạng thái `processing`, màn Lịch, "Đăng cả 3".
- Xong khi: hẹn 1 video lên cả 3 nền tảng, cron tự đăng đúng giờ (lệch ≤ 5 phút), một nền tảng lỗi không làm hỏng hai nền tảng còn lại.

**Giai đoạn 6: AI caption + số liệu**
- `ai_user_keys`, Cài đặt AI, nút "AI viết caption", chống SSRF, `syncPostStats`, bảng số liệu.

**Giai đoạn 7: Hoàn thiện + nộp duyệt**
- `/privacy`, `/terms`, video demo luồng đăng bài cho hồ sơ duyệt, cập nhật `CLAUDE.md` (thêm một mục mô tả tính năng theo đúng văn phong các mục khác: file nào làm gì, cần migration nào, CHƯA thử với gì).
- Nộp: Google (xác minh quyền `youtube.upload`), Meta App Review, TikTok audit.

---

## 10. Việc chủ dự án tự làm ngoài code

1. **Supabase**: chạy migration 0036 trong SQL Editor (project "dashboard"); tạo bucket nếu migration không tạo được; kiểm giới hạn dung lượng file của gói.
2. **Google Cloud** (project đang dùng cho đăng nhập): bật YouTube Data API v3; thêm quyền `youtube.upload` vào màn hình đồng ý; thêm redirect URI `https://cerno.cloud/api/oauth/google_youtube_publish/callback`; thêm tài khoản của mình vào Test users; sau đó nộp xác minh.
3. **Meta for Developers**: tạo app loại Business; thêm Facebook Login for Business; redirect URI `https://cerno.cloud/api/oauth/facebook_pages/callback`; khai báo Privacy Policy URL, Terms URL, Data deletion; thử ở chế độ Development với Page mình quản lý; nộp App Review cho các quyền ở mục 5.2.
4. **TikTok for Developers**: tạo app; thêm Login Kit + Content Posting API, bật Direct Post; redirect URI `https://cerno.cloud/api/oauth/tiktok/callback`; xác minh tên miền `cerno.cloud`; để tài khoản TikTok test ở chế độ riêng tư khi thử; nộp audit kèm video demo.
5. **Khoá cấu hình** (đặt trong bảng `app_config` bằng SQL như CLAUDE.md hướng dẫn, không cần deploy): `META_APP_ID`, `META_APP_SECRET`, `META_GRAPH_VERSION`, `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`. `GOOGLE_CLIENT_ID/SECRET`, `TOKEN_ENCRYPTION_KEY`, `CRON_SECRET` đã có.
6. **Hostinger**: thêm cron 5 phút gọi `/api/cron/publish` (mục 6.5). Nếu `social.cerno.cloud` còn bản cache cũ sau deploy thì xoá cache CDN riêng cho subdomain này.

---

## 11. Rủi ro và lưu ý

- **Thời gian duyệt** là phần lâu nhất (Google xác minh quyền nhạy cảm có thể vài tuần). Làm Giai đoạn 1–2 song song với việc nộp hồ sơ.
- **Hostinger**: route upload/đăng chạy lâu (video lớn) có thể bị ngắt; giữ xử lý tuần tự, ưu tiên cách để nền tảng tự kéo file (Facebook `file_url`), và chunk nhỏ cho YouTube/TikTok.
- **Token TikTok** hết hạn mỗi ngày: luôn đi qua `getAccessToken` (tự làm mới), không cache token trong bộ nhớ.
- **Nội dung trùng lặp**: không tự đăng lại khi đã có `remote_id` (tránh đăng 2 lần nếu nền tảng trả lỗi sau khi đã nhận video). Khi lỗi xảy ra SAU bước upload, ghi `remote_id` trước rồi mới coi là lỗi.
- **Giới hạn kết nối** 10 tài khoản/workspace (migration 0030) gồm cả Analytics và TikTok Shop; nếu không đủ thì nâng trong migration mới.
- **Mở cho người dùng khác**: thêm hạn mức theo gói vào `PLAN_LIMITS` (số bài/ngày, dung lượng lưu trữ) khi mở rộng.

---

## 12. Trạng thái (12/2026)

Đã code đủ Giai đoạn 1–7 (xem mục "Đăng bài 3 nền tảng" trong `CLAUDE.md`). Chốt thêm với chủ dự án khi làm:
video lưu ở Supabase Storage (50 MB/file ở gói miễn phí của Supabase), máy chủ AI tự host chỉ nhận `https://`,
Facebook có bước chọn Page sau khi đăng nhập, giới hạn kết nối OAuth nâng lên 20/workspace (migration 0036).
CHƯA chạy migration 0036 trên Supabase thật và CHƯA thử với app Meta/Google/TikTok thật.

## 12. Instagram + video dài (12/2026; cần migration `0041_instagram.sql`, CHƯA thử với app Meta/tài khoản thật)

### 12.1 Video ngắn hay dài (tự nhận diện, không cần người dùng chọn)
- `videoFormat` / `postFormat` (`lib/publish/types.ts`, có test `publishers/instagram-long.test.ts`): dọc/vuông ≤ 3 phút = ngắn, dài hơn hoặc khung ngang = dài (cùng quy tắc với nhãn Short/Video dài của thư viện).
- YouTube: cùng API, chỉ khác link xem (`/shorts/<id>` hay `/watch?v=<id>`).
- Facebook: Reels API chỉ nhận video dọc ≤ `FB_REEL_MAX_SEC` (90 giây). Video dài/khung ngang đăng thành video thường của Page qua `POST /{page}/videos` (`file_url`, hẹn giờ bằng `published=false` + `scheduled_publish_time`), `publish_ref = v:<id>` (Reel giữ mã trần), số liệu dùng `total_video_views`.
- Instagram: mọi video là Reels (3 giây – 15 phút).
- Nhãn trên giao diện: `platformLabel(p, kind, video)` → "YouTube Shorts" / "Video YouTube", "Facebook Reels" / "Video Facebook", "Instagram Reels". `PLATFORM_LABEL` nay chỉ là tên nền tảng.

### 12.2 Instagram (provider `instagram`, `lib/oauth/instagram.ts` + `lib/publish/publishers/instagram.ts`)
- "Instagram API with **Facebook Login**" (12/2026: app Meta mới KHÔNG còn dùng được "API setup with Instagram login", Meta tự chuyển sang "Unified login" dành cho system user nên không hợp với Cerno). Tài khoản Instagram CHUYÊN NGHIỆP phải **liên kết với một Fanpage**. Quyền `instagram_basic,instagram_content_publish,pages_show_list,pages_read_engagement,business_management` (business_management để thấy Page thuộc Business portfolio).
- Đăng nhập + đổi token dùng chung `facebookPages` (`META_APP_ID/SECRET`); `listAccounts` lấy các Page (cùng các đường lui của Fanpage) rồi đọc `instagram_business_account` của từng Page; mỗi tài khoản Instagram một kết nối, `accountId` = mã tài khoản Instagram, token = Page token (không hết hạn), refresh = `{u, p}` như Fanpage. Không Page nào có Instagram → lỗi `no_instagram`.
- Đăng: `POST /{ig-user-id}/media` trên graph.facebook.com (REELS + `video_url`, hoặc `image_url`) → hỏi `status_code` → `media_publish` → `permalink`. `publish_ref`: `c:<container>` (đang xử lý) / `m:<media>` (đã đăng). Container `EXPIRED` → `PublishResult.restart` xoá `publish_ref` để tải lại. Không có hẹn giờ qua API (Cerno tự đăng). Số liệu: thích + bình luận (lượt xem cần quyền insights, chưa xin).
- Biến cấu hình: dùng `META_APP_ID`, `META_APP_SECRET`, `META_GRAPH_VERSION` của Fanpage; tuỳ chọn `INSTAGRAM_LOGIN_CONFIG_ID` (Configuration ID của Facebook Login for Business có đủ quyền Instagram; KHÔNG dùng `META_LOGIN_CONFIG_ID` của Fanpage). `INSTAGRAM_APP_ID/SECRET` không còn dùng.

### 12.3 Cài đặt app Meta cho Instagram (việc phải làm bên ngoài)
1. developers.facebook.com → app Meta của Cerno → use case **Manage messaging & content on Instagram** → **API setup with Facebook login** → thêm quyền `instagram_basic`, `instagram_content_publish` (và `pages_show_list`, `pages_read_engagement` nếu chưa có). KHÔNG bấm "Create new configuration" ở Unified login.
2. Facebook Login (use case Fanpage) → Settings → Valid OAuth Redirect URIs: thêm `https://cerno.cloud/api/oauth/instagram/callback`, Save.
3. Nếu Fanpage đang dùng `META_LOGIN_CONFIG_ID` (Facebook Login for Business): tạo thêm một Configuration có các quyền ở bước 1 và đặt ID vào `INSTAGRAM_LOGIN_CONFIG_ID` ở `app_config`; không dùng config thì bỏ qua.
4. Liên kết tài khoản Instagram chuyên nghiệp với Fanpage (Fanpage → Cài đặt → Tài khoản được liên kết → Instagram, hoặc Meta Business Suite).
5. Khi app còn ở chế độ Development: người kết nối phải có vai trò trong app (App roles → Roles: Admin/Developer/Tester bằng tài khoản Facebook). Muốn mở cho mọi người: **App Review** xin `instagram_basic` + `instagram_content_publish` (+ quyền Page), xác minh doanh nghiệp, chuyển app sang Live.
6. Instagram tải file từ link có chữ ký của Supabase Storage (hoặc proxy `/api/publish/media/` cho video nhiều phần), nên `NEXT_PUBLIC_SITE_URL` phải là https.
