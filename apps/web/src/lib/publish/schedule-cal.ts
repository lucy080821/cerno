/** Lưới tháng cho lịch chọn ngày đăng: thứ Hai đầu tuần; ô trống là null, ô có ngày là "yyyy-mm-dd". month0 = 0..11. */
export function monthCells(year: number, month0: number): (string | null)[] {
  const lead = (new Date(Date.UTC(year, month0, 1)).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
  const p = (n: number) => String(n).padStart(2, "0");
  return [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${year}-${p(month0 + 1)}-${p(i + 1)}`)];
}
