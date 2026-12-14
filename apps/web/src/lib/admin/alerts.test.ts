import { describe, expect, it } from "vitest";
import { buildAlerts } from "./alerts";
import type { Overview } from "./types";

const base = (): Overview => ({
  generated_at: "2026-12-14T00:00:00Z", days: 30,
  workspaces: { total: 3, paid: 1, free: 2, expiring_7d: 0, expired: 0, paid_never_expire: 0 },
  revenue: { total: 0, last_30d: 0, prev_30d: 0, paid_orders: 0, pending_orders: 0, paying_workspaces: 0, repeat_workspaces: 0, by_month: [], recent: [] },
  users: { total: 3, new_7d: 0, new_30d: 0, active_1d: 0, active_7d: 0, active_30d: 0, signups: [] },
  funnel: { signed_up: 3, connected: 1, uploaded: 1, composed: 1, published: 1, paid_ever: 0 },
  usage: { videos: 1, images: 0, posts: 1, posts_by_status: {}, posts_by_platform: [], uploads: [], published_series: [], scheduled_upcoming: 0, failed_7d: 0, stuck: 0, overdue: 0, recent_failures: [], ai_analyzed: 0 },
  ai: { requests_month: 0, cost_micro_month: 0, users_month: 0, cost_micro_total: 0, by_provider: [] },
  infra: { media_bytes: 0, bucket_bytes: 0, bucket_objects: 0, db_bytes: 0, connections: [], notify_failed_7d: 0 },
  top_workspaces: [],
});
const ctx = { trialDaysLeft: null, storageCapBytes: 1024 ** 3, aiBudgetUsd: 0 };

describe("buildAlerts", () => {
  it("không có gì bất thường thì rỗng", () => expect(buildAlerts(base(), ctx)).toEqual([]));
  it("bài kẹt và quá giờ là mức đỏ", () => {
    const o = base();
    o.usage.stuck = 2;
    o.usage.overdue = 1;
    expect(buildAlerts(o, ctx).map((a) => a.tone)).toEqual(["bad", "bad"]);
  });
  it("storage: 70% vàng, 90% đỏ", () => {
    const o = base();
    o.infra.bucket_bytes = 0.75 * 1024 ** 3;
    expect(buildAlerts(o, ctx)[0]?.tone).toBe("warn");
    o.infra.bucket_bytes = 0.95 * 1024 ** 3;
    expect(buildAlerts(o, ctx)[0]?.tone).toBe("bad");
  });
  it("AI vượt ngân sách", () => {
    const o = base();
    o.ai.cost_micro_month = 12_000_000;
    expect(buildAlerts(o, { ...ctx, aiBudgetUsd: 10 })[0]?.tone).toBe("bad");
  });
  it("dùng thử còn ≤ 7 ngày thì cảnh báo", () => {
    expect(buildAlerts(base(), { ...ctx, trialDaysLeft: 3 })[0]?.tone).toBe("warn");
    expect(buildAlerts(base(), { ...ctx, trialDaysLeft: 40 })[0]?.tone).toBe("ok");
  });
});
