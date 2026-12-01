/**
 * Bộ dịch thuần (không phụ thuộc trình duyệt): tra từ điển Việt → Anh.
 * Khoá = câu tiếng Việt đã chuẩn hoá (gộp khoảng trắng, bỏ khoảng trắng hai đầu). Khoá có `{0}`, `{1}`... là mẫu:
 * `Xoá "{0}"?` khớp mọi tên, và `{0}` trong bản dịch được thay bằng phần đã khớp (đổi thứ tự được: `{1} of {0}`).
 * Không tìm thấy thì trả `null` để nơi gọi giữ nguyên chữ gốc.
 */
export type Dict = Record<string, string>;
export type Translate = (text: string) => string | null;

export const normalize = (s: string) => s.replace(/\s+/g, " ").trim();

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const UNIT = { nghìn: "K", triệu: "M", tỷ: "B" } as const;

/**
 * Số tiền/số lớn viết kiểu Việt ("7,5 triệu", "2,3 tỷ đồng", "12.500.000 đồng") đổi sang kiểu Anh ("7.5M", "2.3B VND", "12,500,000 VND") khi được
 * ghép vào câu tiếng Anh. Chỉ đổi khi cả phần khớp đúng là một số kèm đơn vị (nghìn/triệu/tỷ hoặc "đồng"), nên tên người dùng đặt không bị động tới.
 */
export function localizeAmount(v: string): string {
  const m = /^(-?)(\d[\d.,]*)(?: (nghìn|triệu|tỷ))?(?: (đồng))?$/.exec(v);
  if (!m || (!m[3] && !m[4])) return v;
  const raw = m[2]!;
  const num = raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : /^\d{1,3}(\.\d{3})+$/.test(raw) ? raw.replace(/\./g, "") : raw;
  const [int, frac] = num.split(".");
  const shown = m[3] ? num : `${int!.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}${frac ? `.${frac}` : ""}`;
  return `${m[1]}${shown}${m[3] ? UNIT[m[3] as keyof typeof UNIT] : ""}${m[4] ? " VND" : ""}`;
}

export function makeTranslator(dict: Dict): Translate {
  const exact = new Map<string, string>();
  const patterns: Array<{ re: RegExp; out: string; weight: number }> = [];
  for (const [k, v] of Object.entries(dict)) {
    const key = normalize(k);
    if (/\{\d+\}/.test(key)) {
      const parts = key.split(/(\{\d+\})/);
      const re = parts.map((p) => (/^\{\d+\}$/.test(p) ? "(.+?)" : escapeRe(p))).join("");
      // Mẫu nhiều chữ cố định hơn thì thử trước (cụ thể hơn).
      patterns.push({ re: new RegExp(`^${re}$`), out: v, weight: key.replace(/\{\d+\}/g, "").length });
      // Thứ tự nhóm bắt = thứ tự `{n}` trong khoá; ghi lại để thay đúng chỗ.
      (patterns[patterns.length - 1] as { idx?: number[] }).idx = [...key.matchAll(/\{(\d+)\}/g)].map((m) => Number(m[1]));
    } else exact.set(key, v);
  }
  patterns.sort((a, b) => b.weight - a.weight);

  return (text) => {
    const lead = /^\s*/.exec(text)?.[0] ?? "";
    const trail = /\s*$/.exec(text)?.[0] ?? "";
    const core = normalize(text);
    if (!core) return null;
    const hit = exact.get(core);
    if (hit !== undefined) return lead + hit + trail;
    // Số tiền/số lớn đứng riêng (ô số liệu "7,5 triệu đồng"): đổi sang cách viết tiếng Anh.
    const amount = localizeAmount(core);
    if (amount !== core) return lead + amount + trail;
    for (const p of patterns) {
      const m = p.re.exec(core);
      if (!m) continue;
      const idx = (p as { idx?: number[] }).idx ?? [];
      const args: string[] = [];
      idx.forEach((n, i) => (args[n] = localizeAmount(m[i + 1]!)));
      return lead + p.out.replace(/\{(\d+)\}/g, (_, n: string) => args[Number(n)] ?? "") + trail;
    }
    return null;
  };
}
