/**
 * Dịch mã/lý do lỗi của nền tảng sang câu tiếng Việt nói rõ BỊ GÌ và sửa thế nào (người dùng không hiểu "403", "code 100").
 * Quy tắc khớp theo thứ tự trên chuỗi "status reason code message"; không khớp thì không thêm "Nguyên nhân".
 */
type Rule = [RegExp, string];

const YOUTUBE: Rule[] = [
  [/invalidTags|video keywords/i, "Từ khoá (thẻ) không hợp lệ: có thẻ chứa ký tự < > hoặc tổng thẻ và hashtag dài quá 500 ký tự. Hãy bớt thẻ/hashtag"],
  [/invalidTitle|video title/i, "Tiêu đề không hợp lệ: để trống, dài quá 100 ký tự hoặc chứa ký tự < >"],
  [/invalidDescription|video description/i, "Mô tả không hợp lệ: dài quá 5.000 byte (chữ tiếng Việt có dấu chiếm 2–3 byte mỗi ký tự) hoặc chứa ký tự < >"],
  [/invalidCategoryId|category/i, "Danh mục video không dùng được ở quốc gia của kênh. Hãy chọn danh mục khác"],
  [/invalidPublishAt|publishAt/i, "Giờ hẹn đăng không hợp lệ (phải ở tương lai và công khai)"],
  [/uploadLimitExceeded/i, "Kênh đã đạt giới hạn số video được tải lên trong 24 giờ. Hãy thử lại ngày mai"],
  [/youtubeSignupRequired/i, "Tài khoản Google này chưa tạo kênh YouTube"],
  [/duplicate/i, "YouTube nhận ra video này đã được tải lên kênh trước đó"],
  [/mediaBodyRequired|empty/i, "File video rỗng hoặc tải lên không đầy đủ. Hãy tải lại video vào thư viện"],
  [/too long|videoTooLong|duration/i, "Video dài quá mức kênh được phép. Kênh chưa xác minh số điện thoại chỉ đăng được video tối đa 15 phút"],
  [/forbidden|insufficientPermissions|\b403\b/i, "Kênh chưa cấp đủ quyền tải video hoặc chưa xác minh số điện thoại. Hãy kết nối lại YouTube và tích đủ các quyền"],
];

const FACEBOOK: Rule[] = [
  [/aspect ratio/i, "Tỉ lệ khung hình không đúng (Reels cần video dọc 9:16)"],
  [/duration|too long|too short/i, "Độ dài video không nằm trong giới hạn Facebook cho Reels (3–90 giây)"],
  [/resolution|too small/i, "Độ phân giải video quá thấp (Reels cần tối thiểu 540x960)"],
  [/\b368\b|spam|restricted/i, "Facebook tạm chặn đăng vì nghi spam hoặc Page bị hạn chế. Hãy kiểm tra Page trong Meta Business Suite"],
  [/code 100\b/, "Facebook báo dữ liệu gửi lên không hợp lệ (thường do video sai định dạng hoặc nội dung bài). Xem chi tiết bên dưới"],
  [/code (10|200|3)\b|permission/i, "Page chưa cấp quyền đăng bài cho Cerno. Hãy kết nối lại Page và tích đủ quyền"],
];

const INSTAGRAM: Rule[] = [
  [/media.*not.*ready|2207027/i, "File chưa xử lý xong trên Instagram, đợi một lúc rồi thử lại"],
  [/aspect ratio/i, "Tỉ lệ khung hình không được Instagram chấp nhận (Reels nên là 9:16)"],
  [/caption/i, "Caption không hợp lệ (tối đa 2.200 ký tự, 30 hashtag)"],
  [/professional|business|creator/i, "Tài khoản Instagram phải là tài khoản chuyên nghiệp (Business/Creator) và liên kết với một Fanpage"],
  [/code (10|200|3)\b|permission/i, "Instagram chưa cấp quyền đăng bài cho Cerno. Hãy kết nối lại Instagram và tích đủ quyền"],
  [/code 100\b/, "Instagram báo dữ liệu gửi lên không hợp lệ. Xem chi tiết bên dưới"],
];

const TIKTOK: Rule[] = [
  [/file_format_check_failed/i, "Định dạng file không đúng (TikTok nhận MP4, MOV, WebM với H.264/H.265)"],
  [/duration_check_failed/i, "Độ dài video vượt mức tối đa của tài khoản TikTok này"],
  [/frame_rate_check_failed/i, "Tốc độ khung hình (fps) ngoài khoảng TikTok cho phép (23–60 fps)"],
  [/picture_size_check_failed/i, "Kích thước/độ phân giải không được TikTok chấp nhận"],
  [/url_ownership_unverified/i, "Tên miền chứa ảnh chưa được xác minh trong TikTok Developer (cần xác minh tiền tố https://cerno.cloud/api/publish/media/)"],
  [/reached_active_user_cap/i, "App Cerno đã đạt giới hạn số người dùng khi chưa được TikTok duyệt"],
  [/invalid_param/i, "Có thông tin không hợp lệ (thường là quyền xem hoặc caption). Hãy kiểm tra lại các ô của TikTok"],
  [/invalid_file_upload|file_upload/i, "Tải file lên TikTok không đầy đủ. Hãy thử đăng lại"],
  [/token_not_authorized|scope_not_authorized/i, "Tài khoản TikTok chưa cấp quyền đăng video. Hãy kết nối lại TikTok"],
];

const LINKEDIN: Rule[] = [
  [/duplicate/i, "Nội dung trùng với một bài vừa đăng. Hãy sửa caption"],
  [/\b403\b|ACCESS_DENIED|not enough permissions/i, "Tài khoản chưa cấp quyền đăng bài (w_member_social). Hãy kết nối lại LinkedIn"],
  [/\b404\b/, "Không tìm thấy phiên tải lên hoặc tài nguyên trên LinkedIn (có thể đã hết hạn). Hãy đăng lại"],
  [/commentary|too long|3000/i, "Nội dung bài dài quá 3.000 ký tự"],
  [/\b400\b/, "LinkedIn báo dữ liệu gửi lên không hợp lệ. Xem chi tiết bên dưới"],
];

export const RULES = { youtube: YOUTUBE, facebook: FACEBOOK, instagram: INSTAGRAM, tiktok: TIKTOK, linkedin: LINKEDIN } as const;
export type ErrPlatform = keyof typeof RULES;

/** Câu tiếng Việt giải thích lỗi, hoặc null nếu chưa nhận ra. */
export function explainError(platform: ErrPlatform, text: string): string | null {
  return RULES[platform].find(([re]) => re.test(text))?.[1] ?? null;
}
