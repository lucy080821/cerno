import { describe, expect, it } from "vitest";
import { summarizeAiUsage, vnDays } from "./ai-usage";

describe("mức dùng Claude", () => {
  it("ngày theo giờ VN: 18:00 UTC đã sang ngày hôm sau", () => {
    expect(vnDays(3, Date.parse("2026-12-01T18:00:00Z"))).toEqual(["2026-11-30", "2026-12-01", "2026-12-02"]);
  });
  it("cộng theo ngày và người, ngày trống = 0, bỏ ngày ngoài kỳ, người tốn nhất trước", () => {
    const row = (user_id: string, day: string, cost_micro: number) => ({ user_id, day, requests: 1, input_tokens: 10, output_tokens: 2, cost_micro });
    const s = summarizeAiUsage([row("a", "2026-12-01", 5), row("b", "2026-12-01", 7), row("b", "2026-12-03", 1), row("a", "2026-11-01", 99)], ["2026-12-01", "2026-12-02", "2026-12-03"]);
    expect(s.total).toMatchObject({ requests: 3, input: 30, output: 6, cost: 13 });
    expect(s.days.map((d) => d.cost)).toEqual([12, 0, 1]);
    expect(s.users.map((u) => [u.key, u.cost])).toEqual([["b", 8], ["a", 5]]);
  });
});
