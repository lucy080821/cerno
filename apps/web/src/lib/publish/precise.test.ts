import { describe, expect, it } from "vitest";
import { LOOKAHEAD_MS, NATIVE_CHECK_DELAY_MS, leadMs, planTimers } from "./precise";

const NOW = Date.UTC(2026, 11, 9, 4, 28);
const AT = Date.UTC(2026, 11, 9, 4, 30);
const MB = 1024 * 1024;

describe("canh giờ đăng chính xác", () => {
  it("TikTok bắt đầu sớm hơn, video nặng bắt đầu sớm hơn nữa, có trần", () => {
    expect(leadMs("tiktok", 0)).toBe(40_000);
    expect(leadMs("tiktok", 30 * MB)).toBe(70_000);
    expect(leadMs("tiktok", 500 * MB)).toBe(120_000);
    expect(leadMs("youtube", 30 * MB)).toBeLessThan(leadMs("tiktok", 30 * MB));
  });
  it("đặt hẹn đúng thời điểm bắt đầu, bỏ bài đã hẹn và bài còn xa", () => {
    const posts = [
      { id: "a", platform: "tiktok" as const, scheduledAt: new Date(AT).toISOString(), sizeBytes: 20 * MB },
      { id: "b", platform: "tiktok" as const, scheduledAt: new Date(NOW + LOOKAHEAD_MS + 5 * 60_000).toISOString(), sizeBytes: 0 },
      { id: "c", platform: "facebook" as const, scheduledAt: new Date(AT).toISOString(), sizeBytes: 0 },
    ];
    const plan = planTimers(posts, NOW, new Set([`c|${AT}`]));
    expect(plan).toEqual([{ id: "a", key: `a|${AT}`, fireAt: AT - 60_000 }]);
  });
  it("bài đã tới/quá giờ thì chạy ngay", () => {
    const plan = planTimers([{ id: "a", platform: "tiktok", scheduledAt: new Date(NOW - 30_000).toISOString(), sizeBytes: 0 }], NOW, new Set());
    expect(plan[0]!.fireAt).toBe(NOW);
  });
  it("đổi giờ thì khoá mới, hẹn lại", () => {
    const plan = planTimers([{ id: "a", platform: "tiktok", scheduledAt: new Date(AT + 60_000).toISOString(), sizeBytes: 0 }], NOW, new Set([`a|${AT}`]));
    expect(plan).toHaveLength(1);
  });
  it("bài đã hẹn sẵn trên nền tảng: kiểm tra ngay SAU giờ hẹn, không đăng sớm", () => {
    const plan = planTimers([{ id: "n", platform: "youtube", scheduledAt: new Date(AT).toISOString(), sizeBytes: 20 * MB, native: true }], NOW, new Set());
    expect(plan).toEqual([{ id: "n", key: `n|${AT}`, fireAt: AT + NATIVE_CHECK_DELAY_MS }]);
  });
});
