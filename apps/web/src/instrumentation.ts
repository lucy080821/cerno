/**
 * Chạy MỘT lần khi máy chủ Next.js khởi động (trước khi nhận yêu cầu).
 * Nạp cấu hình từ bảng `app_config` (migration 0032) vào process.env rồi tự đăng ký webhook Telegram.
 * Phần chạy thật nằm ở instrumentation-node.ts (dùng node:crypto) và chỉ được nạp ở runtime Node.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { initNode } = await import("./instrumentation-node");
    await initNode();
  }
}
