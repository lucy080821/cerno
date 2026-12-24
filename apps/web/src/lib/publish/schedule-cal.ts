import { isoToVnLocal, type PostItem } from "./types";

/** Tên thứ/tháng trên lịch chọn thẳng theo ngôn ngữ, không qua từ điển: "T2" quá ngắn, dễ dịch nhầm chữ khác. */
export const MONTH_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const DOW = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
export const DOW_EN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Lưới tháng cho lịch chọn ngày đăng: thứ Hai đầu tuần; ô trống là null, ô có ngày là "yyyy-mm-dd". month0 = 0..11. */
export function monthCells(year: number, month0: number): (string | null)[] {
  const lead = (new Date(Date.UTC(year, month0, 1)).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
  const p = (n: number) => String(n).padStart(2, "0");
  return [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${year}-${p(month0 + 1)}-${p(i + 1)}`)];
}

const DEFAULT_TIMES = ["07:30", "12:00", "19:30", "21:00"];
const DAY_MIN = 1440;
/** Hai giờ cách nhau tới 30 phút coi là cùng một thói quen. */
const NEAR_MIN = 30;

const toMin = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
/** Tính vòng qua nửa đêm: 23:50 và 00:10 cách nhau 20 phút. */
const near = (a: number, b: number) => {
  const d = Math.abs(a - b);
  return Math.min(d, DAY_MIN - d) <= NEAR_MIN;
};

/**
 * 4 giờ chọn nhanh ("HH:mm", giờ VN), xếp theo giờ trong ngày: các khung giờ người dùng hay đăng nhất (từ 2 lần trở lên), thiếu thì bù giờ mặc định.
 * Một video đăng cùng giờ lên nhiều nền tảng chỉ tính một lần; nháp và bài đã huỷ không tính.
 */
export function quickTimes(posts: Pick<PostItem, "videoId" | "status" | "scheduledAt" | "publishedAt">[]): { times: string[]; learned: boolean } {
  const seen = new Set<string>();
  for (const p of posts) {
    const at = p.scheduledAt ?? p.publishedAt;
    if (!at || p.status === "draft" || p.status === "canceled") continue;
    const min = (Math.round(toMin(isoToVnLocal(at).slice(11)) / 5) * 5) % DAY_MIN;
    seen.add(`${p.videoId}|${isoToVnLocal(at).slice(0, 10)}|${min}`);
  }
  let pool = [...seen].map((k) => +k.split("|")[2]!);
  const picked: number[] = [];
  while (picked.length < DEFAULT_TIMES.length) {
    const score = (m: number) => pool.filter((x) => near(x, m)).length * 1000 + pool.filter((x) => x === m).length;
    const best = [...new Set(pool)].sort((a, b) => score(b) - score(a) || a - b)[0];
    if (best === undefined || score(best) < 2000) break;
    picked.push(best);
    pool = pool.filter((x) => !near(x, best));
  }
  const learned = picked.length > 0;
  for (const m of DEFAULT_TIMES.map(toMin)) if (picked.length < DEFAULT_TIMES.length && !picked.some((x) => near(x, m))) picked.push(m);
  const p2 = (n: number) => String(n).padStart(2, "0");
  return { times: picked.sort((a, b) => a - b).map((m) => `${p2(Math.floor(m / 60))}:${p2(m % 60)}`), learned };
}

/** "19:30" → "07:30 PM". */
export const to12h = (t: string): string => `${String(+t.slice(0, 2) % 12 || 12).padStart(2, "0")}:${t.slice(3, 5)} ${+t.slice(0, 2) < 12 ? "AM" : "PM"}`;
