export interface AiUsageRow { user_id: string; day: string; requests: number; input_tokens: number; output_tokens: number; cost_micro: number }
export interface AiUsageTotal { key: string; requests: number; input: number; output: number; cost: number }
export interface AiUsageSummary { total: AiUsageTotal; days: AiUsageTotal[]; users: AiUsageTotal[] }

/** `n` ngày gần nhất theo giờ VN (cũ → mới, gồm hôm nay), dạng yyyy-mm-dd như cột `ai_usage.day`. */
export const vnDays = (n: number, now = Date.now()): string[] =>
  Array.from({ length: n }, (_, i) => new Date(now + 7 * 3600_000 - (n - 1 - i) * 86_400_000).toISOString().slice(0, 10));

const empty = (key: string): AiUsageTotal => ({ key, requests: 0, input: 0, output: 0, cost: 0 });

/** Cộng dồn theo ngày (ngày trống = 0) và theo người (tốn nhất trước). */
export function summarizeAiUsage(rows: AiUsageRow[], range: string[]): AiUsageSummary {
  const total = empty("total");
  const days = new Map(range.map((d) => [d, empty(d)]));
  const users = new Map<string, AiUsageTotal>();
  for (const r of rows) {
    const day = days.get(r.day);
    if (!day) continue;
    const user = users.get(r.user_id) ?? empty(r.user_id);
    users.set(r.user_id, user);
    for (const t of [total, day, user]) {
      t.requests += r.requests;
      t.input += r.input_tokens;
      t.output += r.output_tokens;
      t.cost += r.cost_micro;
    }
  }
  return { total, days: [...days.values()], users: [...users.values()].sort((a, b) => b.cost - a.cost) };
}
