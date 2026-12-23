import { publishHref } from "./nav";

/** Các bước của quick tour, theo thứ tự. `side` = nút nằm ở thanh bên (điện thoại phải mở ngăn kéo). */
export interface TourStep {
  target: string;
  side?: true;
  title: string;
  body: string;
}
const nav = (href: string) => ({ target: `nav a[href="${href}"]`, side: true as const });

export const TOUR_HREF = "/publish?tour=1";
export const TOUR: TourStep[] = [
  { target: '[data-tour="upload"]', title: "Tải video lên", body: "Bắt đầu từ đây. Chọn video hoặc kéo thả vào trang, rồi để AI nghe lời thoại và viết caption." },
  { ...nav("/edit"), title: "Sửa video", body: "Cắt ghép, thêm chữ, phụ đề và cảnh minh hoạ ngay trên trình duyệt." },
  { ...nav(publishHref("accounts")), title: "Tài khoản", body: "Kết nối Facebook, YouTube, TikTok, Instagram, LinkedIn để đăng từ một chỗ." },
  { ...nav(publishHref("calendar")), title: "Lịch đăng", body: "Xem các bài đã hẹn. Kéo bài sang ngày khác để đổi lịch." },
  { ...nav(publishHref("posts")), title: "Trạng thái và số liệu", body: "Biết bài nào đã lên, bài nào lỗi và mỗi bài có bao nhiêu lượt xem." },
  { ...nav("/ai"), title: "Hỏi AI", body: "Hỏi bằng lời thường, ví dụ “tuần này có bài nào chưa đăng?”" },
  { ...nav("/settings"), title: "Cài đặt", body: "Đặt giọng văn thương hiệu và giờ đăng ưa thích để AI viết đúng ý bạn." },
  { target: '[data-tour="bell"]', title: "Thông báo của bạn", body: "Bài lỗi, bài đã lên và tin từ Cerno đều nằm ở đây." },
];

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const EDGE = 16;
const GAP = 80;
const clamp = (v: number, max: number) => Math.max(EDGE, Math.min(max, v));

/** Chỗ đặt khung chữ quanh nút (bên phải thanh bên, không thì trên/dưới nút) và đường cong nối khung chữ tới nút. */
export function placeTour(t: Box, W: number, H: number, card: { w: number; h: number }) {
  const beside = t.x + t.w + 110 + card.w + EDGE <= W && t.x < W / 3;
  const up = !beside && t.y > H / 2;
  const x = beside ? t.x + t.w + 110 : clamp(t.x + t.w / 2 - card.w * 0.75, W - card.w - EDGE);
  const y = clamp(beside ? t.y - 70 : up ? t.y - card.h - GAP : t.y + t.h + GAP, H - card.h - EDGE);
  const from = beside ? [x - 6, y + 60] : [x + card.w * 0.35, up ? y + card.h + 6 : y - 6];
  const to = beside ? [t.x + t.w + 8, t.y + t.h / 2] : [t.x + t.w / 2, up ? t.y - 8 : t.y + t.h + 8];
  const bend = beside ? [(from[0]! + to[0]!) / 2, Math.min(from[1]!, to[1]!) - 30] : [from[0]!, (from[1]! + to[1]!) / 2 + (up ? 20 : -20)];
  return { x, y, path: `M${from} Q${bend} ${to}` };
}
