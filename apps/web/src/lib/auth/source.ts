import { rootOf } from "@/lib/verticals/registry";

/** Cookie phiên (mất khi đóng trình duyệt) nhớ người dùng tới Cerno từ đâu ở lần mở đầu tiên; máy chủ đọc lúc tạo tài khoản. */
export const SOURCE_COOKIE = "cerno_src";

const CLICK_IDS: [string, string][] = [["fbclid", "facebook"], ["gclid", "google ads"], ["ttclid", "tiktok ads"]];

/** Giá trị cookie do trình duyệt gửi nên không tin: bỏ ký tự điều khiển, cắt ngắn; null nếu trống. */
export function cleanSource(v: string | null | undefined): string | null {
  return (v ?? "").replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").trim().slice(0, 200) || null;
}

/** "facebook / cpc / tet-sale" (UTM), "facebook" (mã bấm quảng cáo), "www.google.com" (trang giới thiệu) hoặc "direct". */
export function describeSource(search: string, referrer: string, host: string, configuredRoot: string | null): string {
  const q = new URLSearchParams(search);
  const utm = cleanSource(["utm_source", "utm_medium", "utm_campaign"].map((k) => q.get(k)?.trim()).filter(Boolean).join(" / "));
  if (utm) return utm;
  const click = CLICK_IDS.find(([k]) => q.has(k));
  if (click) return click[1];
  try {
    const from = new URL(referrer).hostname;
    if (from !== host && rootOf(from, configuredRoot) !== (rootOf(host, configuredRoot) ?? host)) return from;
  } catch {
    /* không có trang giới thiệu */
  }
  return "direct";
}
