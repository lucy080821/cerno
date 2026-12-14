/**
 * Đợt dùng thử mọi workspace (`TRIAL_ALL_PAID_UNTIL`). Giá trị lưu ở `app_config`:
 *  - `yyyy-mm-dd` = dùng thử tới hết ngày đó (giờ VN);
 *  - `off` = tắt. KHÔNG xoá dòng: tiến trình Node đã nạp biến vào `process.env` và việc nạp lại chỉ ghi đè chứ không gỡ biến,
 *    nên xoá dòng thì giá trị cũ còn nằm trong bộ nhớ tới khi khởi động lại.
 */
export const TRIAL_KEY = "TRIAL_ALL_PAID_UNTIL";
export const TRIAL_OFF = "off";
const MAX_DAYS_AHEAD = 366;

export type TrialParse = { ok: true; value: string } | { ok: false; error: string };

function todayVn(now: Date): number {
  const t = new Date(now.getTime() + 7 * 3600_000);
  return Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate());
}

/** Kiểm giá trị người nhập: ngày thật, không ở quá khứ (tính theo giờ VN), không quá 1 năm. Trống hoặc "off" = tắt. */
export function parseTrialInput(raw: unknown, now: Date = new Date()): TrialParse {
  const s = typeof raw === "string" ? raw.trim() : "";
  if (s === "" || s.toLowerCase() === TRIAL_OFF) return { ok: true, value: TRIAL_OFF };
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return { ok: false, error: "Ngày phải có dạng yyyy-mm-dd." };
  const [y, mo, d] = [+m[1]!, +m[2]!, +m[3]!];
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return { ok: false, error: "Ngày không tồn tại." };
  const today = todayVn(now);
  if (t.getTime() < today) return { ok: false, error: "Ngày đã qua. Muốn tắt đợt dùng thử thì để trống." };
  if (t.getTime() - today > MAX_DAYS_AHEAD * 86_400_000) return { ok: false, error: "Chỉ được đặt tối đa 1 năm kể từ hôm nay." };
  return { ok: true, value: s };
}

/** Số ngày còn lại của đợt dùng thử (0 = hết hôm nay), null nếu đang tắt hoặc đã qua. */
export function trialDaysLeft(value: string | null | undefined, now: Date = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((value ?? "").trim());
  if (!m) return null;
  const days = Math.round((Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!) - todayVn(now)) / 86_400_000);
  return days < 0 ? null : days;
}
