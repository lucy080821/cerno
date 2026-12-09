/**
 * Phát hiện chữ "điền vào chỗ trống" kiểu `[Hook mạnh nhất]`, `#[hashtag1]`: AI không có gì để đọc thì hay trả khuôn mẫu thay vì nội dung thật.
 * Dùng chung ở máy chủ (loại kết quả hỏng) và trình duyệt (bỏ bản nháp cũ đã lưu có chữ này).
 */
const PLACEHOLDER = /\[[^\]\n]{1,60}\]/;

export const hasPlaceholder = (s: string): boolean => PLACEHOLDER.test(s);

/** Đủ thông tin để AI viết thật: có lời thoại (≥ 6 từ), AI đã xem hình (mô tả ≥ 30 ký tự) hoặc người dùng đã mô tả nội dung (≥ 12 ký tự). */
export function hasEnoughInfo(info: { transcript?: string; note?: string; visual?: string }): boolean {
  const words = (info.transcript ?? "").trim().split(/\s+/).filter(Boolean).length;
  return words >= 6 || (info.visual ?? "").trim().length >= 30 || (info.note ?? "").trim().length >= 12;
}

export const NEED_INFO_MESSAGE =
  "AI chưa có gì để đọc hay xem: video chưa có lời thoại, AI chưa xem hình và bạn chưa mô tả nội dung. Hãy bấm “AI xem và nghe video” hoặc nhập mô tả ở ô bên trái rồi thử lại.";
