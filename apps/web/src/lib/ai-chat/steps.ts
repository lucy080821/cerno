/** Các bước AI đã tra cứu trong một lượt trả lời (từ sự kiện trạng thái), hiện ở bảng "Phân tích". */
export const MAX_STEPS = 40;

/** Thêm một dòng trạng thái vào danh sách bước: bỏ dòng trống/trùng dòng liền trước, giữ tối đa `MAX_STEPS` bước đầu. */
export function pushStep(steps: readonly string[], text: string): string[] {
  const t = text.trim();
  if (!t || steps[steps.length - 1] === t || steps.length >= MAX_STEPS) return steps as string[];
  return [...steps, t];
}
