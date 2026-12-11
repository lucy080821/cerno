<!-- Tách từ CLAUDE.md gốc, nội dung giữ nguyên. Mảng: App mobile Expo. Chữ "ở trên"/"mục X" có thể trỏ sang file khác trong docs/claude/. -->

## Mobile: chạy thử bằng Expo Go khi camera iPhone hỏng (không quét được QR)

Cần Node >= 22.13 (Expo 58). iPhone và máy tính cùng Wi-Fi. Chạy `npm run dev:mobile`, terminal in link `exp://IP:8081`:
1. Expo Go → **Enter URL manually** → dán link.
2. Hoặc gửi link vào Notes/Zalo/Telegram rồi bấm trên iPhone.
3. Hoặc `npm run mobile:login` và đăng nhập cùng tài khoản Expo trong Expo Go: dự án hiện trong danh sách.
Không vào được: cho phép Node.js qua firewall Windows (mạng Private) hoặc dùng `npm run dev:mobile:tunnel`.
Push từ xa không chạy trong Expo Go trên Android (SDK 53+): cần development build.
