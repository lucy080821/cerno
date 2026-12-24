/** Quan hệ giữa các view ở schema `analytics` (view không có khoá ngoại nên khai báo tay). Thêm view/cột nối mới thì thêm ở đây; test đối chiếu với migration. */
export interface Relation { from: string; column: string; to: string }

const rel = (from: string, ...pairs: [column: string, to: string][]): Relation[] => pairs.map(([column, to]) => ({ from, column, to }));

/** Mọi đường nối đều trỏ tới cột `id` của bảng đích. */
export const RELATIONS: Relation[] = [
  ...rel("workspaces", ["owner_id", "users"]),
  ...rel("workspace_members", ["workspace_id", "workspaces"], ["user_id", "users"]),
  ...rel("channels", ["workspace_id", "workspaces"]),
  ...rel("connections", ["workspace_id", "workspaces"], ["channel_id", "channels"], ["created_by", "users"]),
  ...rel("media", ["workspace_id", "workspaces"], ["created_by", "users"]),
  ...rel("posts", ["workspace_id", "workspaces"], ["media_id", "media"], ["connection_id", "connections"], ["created_by", "users"]),
  ...rel("payments", ["workspace_id", "workspaces"], ["created_by", "users"]),
  ...rel("mail_log", ["workspace_id", "workspaces"]),
  ...rel("ai_chats", ["workspace_id", "workspaces"], ["user_id", "users"]),
  ...rel("feedback", ["workspace_id", "workspaces"], ["user_id", "users"]),
  ...rel("ai_usage", ["user_id", "users"]),
  ...rel("ai_own_usage", ["user_id", "users"]),
  ...rel("feature_usage", ["user_id", "users"]),
  ...rel("notification_reads", ["user_id", "users"]),
];

/** Mỗi bảng chứa gì, bằng lời dễ hiểu. */
export const TABLE_NOTES: Record<string, string> = {
  users: "Người dùng. Email đã che.",
  workspaces: "Không gian làm việc, nơi gắn gói và hạn dùng.",
  workspace_members: "Ai thuộc workspace nào.",
  channels: "Kênh, tức nhóm tài khoản của một thương hiệu.",
  connections: "Tài khoản Facebook, YouTube, TikTok... đã kết nối.",
  media: "Video và ảnh trong thư viện.",
  posts: "Bài đã soạn, đã hẹn, đã đăng, kèm lượt xem.",
  payments: "Đơn thanh toán.",
  ai_usage: "Lượt gọi Claude bằng khoá của Cerno, theo ngày.",
  ai_own_usage: "Lượt gọi Claude bằng khoá riêng của người dùng.",
  ai_chats: "Cuộc trò chuyện với AI, không có nội dung.",
  feature_usage: "Bộ đếm lượt dùng theo tháng của tính năng có hạn mức.",
  feedback: "Góp ý, không có nội dung.",
  announcements: "Tin admin gửi tới chuông thông báo.",
  notification_reads: "Ai đã đọc thông báo nào. Tin admin có key là 'a:' ghép với announcements.id.",
  mail_log: "Email tự động đã gửi cho workspace.",
};

/** Vị trí trên sơ đồ: từng cột từ trái sang, xếp để bảng nối nhau nằm ở hai cột cạnh nhau (đường nối không chạy khuất sau bảng khác). Bảng không có ở đây vẫn hiện ở cột cuối. */
const LAYOUT = [
  ["ai_usage", "ai_own_usage", "feature_usage", "notification_reads", "announcements"],
  ["users"],
  ["workspace_members", "ai_chats", "feedback", "payments", "media", "posts", "connections"],
  ["workspaces", "mail_log", "channels"],
];
export const CARD_W = 206, HEAD_H = 34, ROW_H = 23;
const GAP_X = 92, GAP_Y = 18, PAD = 12, LOOP = 40; // LOOP = chỗ cho đường nối vòng của hai bảng cùng cột

export interface Card { name: string; x: number; y: number; h: number; keys: { name: string; pk: boolean }[]; total: number }

export function layoutTables(tables: { name: string; columns: { name: string }[] }[]): { cards: Card[]; width: number; height: number } {
  const known = new Set(LAYOUT.flat());
  const columns = LAYOUT.map((c, i) => (i === LAYOUT.length - 1 ? [...c, ...tables.map((t) => t.name).filter((n) => !known.has(n))] : c));
  const cards: Card[] = [];
  const ends: number[] = [];
  columns.forEach((names, i) => {
    let y = PAD;
    for (const name of names) {
      const t = tables.find((x) => x.name === name);
      if (!t) continue;
      const fks = new Set(RELATIONS.filter((r) => r.from === name).map((r) => r.column));
      const keys = t.columns.filter((c) => c.name === "id" || fks.has(c.name)).map((c) => ({ name: c.name, pk: c.name === "id" }));
      const h = HEAD_H + keys.length * ROW_H + 6;
      cards.push({ name, x: PAD + i * (CARD_W + GAP_X), y, h, keys, total: t.columns.length });
      y += h + GAP_Y;
    }
    ends.push(y - GAP_Y + PAD);
  });
  const height = Math.max(...ends);
  for (const c of cards) c.y += (height - ends[columns.findIndex((names) => names.includes(c.name))]!) / 2; // canh giữa từng cột
  return { cards, height, width: PAD * 2 + LOOP + columns.length * CARD_W + (columns.length - 1) * GAP_X};
}

/** Đường nối từ cột khoá ngoại tới cột `id` của bảng đích. */
export function linkPath(cards: Card[], r: Relation): string | null {
  const a = cards.find((c) => c.name === r.from), b = cards.find((c) => c.name === r.to);
  if (!a || !b) return null;
  const at = (c: Card, col: string) => c.y + HEAD_H + (Math.max(0, c.keys.findIndex((k) => k.name === col)) + 0.5) * ROW_H;
  const y1 = at(a, r.column), y2 = at(b, "id");
  if (a.x === b.x) { // cùng cột: vòng ra bên phải
    const x = a.x + CARD_W;
    return `M${x} ${y1}C${x + LOOP} ${y1} ${x + LOOP} ${y2} ${x} ${y2}`;
  }
  const right = b.x > a.x;
  const x1 = a.x + (right ? CARD_W : 0), x2 = b.x + (right ? 0 : CARD_W), mid = (x1 + x2) / 2;
  return `M${x1} ${y1}C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`;
}

export const joinSql = (r: Relation): string => `select *\nfrom ${r.from}\njoin ${r.to} on ${r.to}.id = ${r.from}.${r.column}\nlimit 100`;
