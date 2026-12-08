/**
 * Gợi ý sửa tên miền email gõ nhầm ("gmial.com" → "gmail.com"), như ô email ở trang đăng nhập.
 * Chỉ so với vài tên miền phổ biến; tên miền công ty thì không đoán.
 */
const DOMAINS = ["gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "icloud.com", "live.com", "yahoo.com.vn", "outlook.com.vn"];

function distance(a: string, b: string): number {
  // Damerau–Levenshtein rút gọn (có đổi chỗ hai ký tự liền nhau: "gmial" ↔ "gmail").
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** Trả email đã sửa tên miền, hoặc null nếu không có gì đáng gợi ý. */
export function suggestEmail(input: string): string | null {
  const email = input.trim().toLowerCase();
  const at = email.lastIndexOf("@");
  if (at < 1) return null;
  const domain = email.slice(at + 1);
  if (domain.length < 4 || DOMAINS.includes(domain)) return null;
  let best: string | null = null;
  let bestD = Infinity;
  for (const d of DOMAINS) {
    const dist = distance(domain, d);
    if (dist < bestD) {
      bestD = dist;
      best = d;
    }
  }
  return best && bestD <= 2 ? `${email.slice(0, at)}@${best}` : null;
}
