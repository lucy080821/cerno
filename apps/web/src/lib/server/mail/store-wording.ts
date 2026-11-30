import type { BuiltEmail } from "./invite-email";

/**
 * Email báo cáo/cảnh báo dùng chung khung chữ với bản theo dashboard ("Mở dashboard", "của dashboard này"...). Với luật/đăng ký
 * theo CỬA HÀNG (không có dashboard) đổi các cụm cố định đó cho đúng nghĩa. Chỉ đổi các câu mẫu của hệ thống, không đụng chữ do người dùng đặt
 * ngoài các cụm này.
 */
/** Cách gọi phạm vi của email: tiếng Việt (chữ thường, dùng giữa câu và viết hoa chữ đầu ở đầu dòng) và tiếng Anh. */
export interface ScopeNoun {
  vi: string;
  en: string;
}

export const STORE_NOUN: ScopeNoun = { vi: "cửa hàng", en: "store" };

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const pairs = (n: ScopeNoun): [RegExp, string][] => [
  [/của dashboard (?=["“])/g, `của ${n.vi} `],
  [/the dashboard (?=["“])/g, `the ${n.en} `],
  [/Mở dashboard/g, "Mở Cerno"],
  [/Open dashboard/g, "Open Cerno"],
  [/của dashboard này/g, `của ${n.vi} này`],
  [/this dashboard(?:'|&#39;|&#x27;)s/g, `this ${n.en}'s`],
  [/^Dashboard: /gm, `${cap(n.vi)}: `],
  [/xem trong dashboard/g, "xem trong Cerno"],
  [/see the dashboard/g, "see Cerno"],
];

/** Đổi các cụm "dashboard" cố định của email sang phạm vi `noun` (cửa hàng, kênh, tài khoản quảng cáo, website). */
export function scopeWording(m: BuiltEmail, noun: ScopeNoun): BuiltEmail {
  const ps = pairs(noun);
  const swap = (s: string) => ps.reduce((acc, [re, to]) => acc.replace(re, to), s);
  return { ...m, subject: swap(m.subject), html: swap(m.html), text: swap(m.text) };
}

export function storeWording(m: BuiltEmail): BuiltEmail {
  return scopeWording(m, STORE_NOUN);
}
