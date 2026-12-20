import { describe, expect, it } from "vitest";
import { AlertCondition } from "@dashboard/schema";
import { PLAN_LIMITS } from "./limits";
import { aiParseViolation, alertViolation, channelViolation, formatBytes, isChannelProvider, limitsOf, storageViolation, mailLimitMessage, monthKeyVn, normalizePlan, reportViolation, startOfDayVn } from "./plan";

const cond = (c: unknown) => AlertCondition.parse(c);
const threshold = cond({ type: "threshold", op: "lt", value: 1 });
const change = cond({ type: "change", op: "drop_pct", value: 10, vs: "prev_period" });
const anomaly = cond({ type: "anomaly", sensitivity: "low", lookback: 4 });
const perGroup = cond({ type: "per_group", inner: { type: "threshold", op: "lt", value: 1 } });
const stale = cond({ type: "stale", hours: 24 });

describe("bảng gói", () => {
  it("gói miễn phí đúng đặc tả", () => {
    const f = PLAN_LIMITS.free;
    expect(f).toMatchObject({ reportSubscriptions: 1, aiReports: false, alertRules: 2, aiAlertParsePerMonth: 5 });
    expect(f.reportFrequencies).toEqual(["weekly"]);
    expect(f.alertTypes).toEqual(["threshold", "change"]);
    expect(f.channels).toEqual(["email", "telegram"]);
    expect(f.telegramAlertRules).toBe(1);
    expect(f.telegramReports).toBe(1);
  });
  it("gói trả phí đúng đặc tả", () => {
    const p = PLAN_LIMITS.paid;
    expect(p).toMatchObject({ reportSubscriptions: 20, aiReports: true, alertRules: 30, aiAlertParsePerMonth: null });
    expect(p.alertTypes).toEqual(["threshold", "change", "anomaly", "per_group", "stale"]);
    expect(p.channels).toEqual(["email", "telegram"]);
    expect(p.reportFrequencies).toEqual(["daily", "weekly", "monthly"]);
  });
  it("trả phí luôn rộng hơn miễn phí", () => {
    expect(PLAN_LIMITS.paid.mailsPerDay).toBeGreaterThan(PLAN_LIMITS.free.mailsPerDay);
  });
  it("normalizePlan: giá trị lạ/thiếu là miễn phí", () => {
    expect(normalizePlan("paid")).toBe("paid");
    for (const v of ["free", "", null, undefined, "PAID", "enterprise", 1]) expect(normalizePlan(v), String(v)).toBe("free");
    expect(limitsOf("free").label).toBe("Miễn phí");
  });
});

describe("reportViolation", () => {
  it("Telegram: gói miễn phí được 1 báo cáo, báo cáo thứ hai bị chặn; trả phí nhiều hơn; email luôn được", () => {
    expect(reportViolation("free", { frequency: "weekly", channels: ["email"] }, 0, true)).toBeNull();
    expect(reportViolation("free", { frequency: "weekly", channels: ["email", "telegram"] }, 0, true, 0)).toBeNull();
    expect(reportViolation("free", { frequency: "weekly", channels: ["email", "telegram"] }, 0, true, 1)?.message).toMatch(/tối đa 1 báo cáo/);
    // Đã đủ hạn mức Telegram vẫn tạo được báo cáo chỉ email.
    expect(reportViolation("free", { frequency: "weekly", channels: ["email"] }, 0, true, 1)).toBeNull();
    expect(reportViolation("paid", { frequency: "daily", channels: ["email", "telegram"] }, 0, true, 5)).toBeNull();
    expect(reportViolation("free", { frequency: "weekly", channels: ["email", "sms"] }, 0, true)?.message).toMatch(/chỉ gửi báo cáo qua email/);
    expect(reportViolation("paid", { frequency: "daily", channels: ["email", "telegram"] }, 0, true)).toBeNull();
    // Sửa đăng ký cũ (isNew = false) mà không đụng kênh vẫn qua.
    expect(reportViolation("free", { frequency: "weekly" }, 99, false)).toBeNull();
  });
  it("miễn phí: chỉ hằng tuần; daily/monthly bị chặn kèm thông báo", () => {
    expect(reportViolation("free", { frequency: "weekly" }, 0, true)).toBeNull();
    const d = reportViolation("free", { frequency: "daily" }, 0, true);
    expect(d).toMatchObject({ code: "plan_limit" });
    expect(d?.message).toMatch(/hằng tuần/);
    expect(d?.message).toMatch(/hằng ngày/);
    expect(reportViolation("free", { frequency: "monthly" }, 0, true)?.code).toBe("plan_limit");
  });
  it("miễn phí: 1 người nhận mỗi dashboard (tạo thứ hai bị chặn)", () => {
    expect(reportViolation("free", { frequency: "weekly" }, 0, true)).toBeNull();
    expect(reportViolation("free", { frequency: "weekly" }, 1, true)?.message).toMatch(/tối đa 1 người nhận/);
  });
  it("sửa đăng ký đã có không bị tính hạn mức số lượng (workspace bị hạ gói vẫn sửa được)", () => {
    expect(reportViolation("free", { frequency: "weekly" }, 5, false)).toBeNull();
    // nhưng đổi sang tần suất không được phép thì vẫn bị chặn
    expect(reportViolation("free", { frequency: "daily" }, 5, false)?.code).toBe("plan_limit");
  });
  it("trả phí: đủ tần suất, tối đa 20", () => {
    for (const f of ["daily", "weekly", "monthly"] as const) expect(reportViolation("paid", { frequency: f }, 3, true)).toBeNull();
    expect(reportViolation("paid", { frequency: "daily" }, 19, true)).toBeNull();
    expect(reportViolation("paid", { frequency: "daily" }, 20, true)?.message).toMatch(/tối đa 20/);
  });
});

describe("alertViolation", () => {
  const email = ["email"];
  it("miễn phí: chỉ ngưỡng và thay đổi; anomaly, theo nhóm, stale bị chặn", () => {
    expect(alertViolation("free", { condition: threshold, channels: email }, 0, true)).toBeNull();
    expect(alertViolation("free", { condition: change, channels: email }, 0, true)).toBeNull();
    for (const c of [anomaly, perGroup, stale]) {
      const v = alertViolation("free", { condition: c, channels: email }, 0, true);
      expect(v?.code, c.type).toBe("plan_limit");
      expect(v?.message).toMatch(/nâng cấp/);
    }
  });
  it("miễn phí: tối đa 2 luật mỗi dashboard", () => {
    expect(alertViolation("free", { condition: threshold, channels: email }, 1, true)).toBeNull();
    expect(alertViolation("free", { condition: threshold, channels: email }, 2, true)?.message).toMatch(/tối đa 2 cảnh báo/);
    expect(alertViolation("free", { condition: threshold, channels: email }, 9, false)).toBeNull(); // sửa luật cũ
  });
  it("Telegram: miễn phí được 1 cảnh báo, cảnh báo thứ hai bị chặn; trả phí có nhiều hơn", () => {
    expect(alertViolation("free", { condition: threshold, channels: ["email", "telegram"] }, 0, true, 0)).toBeNull();
    expect(alertViolation("free", { condition: threshold, channels: ["email", "telegram"] }, 0, true, 1)?.message).toMatch(/tối đa 1 cảnh báo/);
    expect(alertViolation("free", { condition: threshold, channels: email }, 0, true, 1)).toBeNull();
    // Sửa chính luật đang giữ chỗ Telegram (telegramOthers không tính nó) vẫn qua.
    expect(alertViolation("free", { condition: threshold, channels: ["email", "telegram"] }, 0, false, 0)).toBeNull();
    expect(alertViolation("paid", { condition: threshold, channels: ["email", "telegram"] }, 0, true)).toBeNull();
  });
  it("trả phí: đủ 5 loại, tối đa 30 luật", () => {
    for (const c of [threshold, change, anomaly, perGroup, stale]) expect(alertViolation("paid", { condition: c, channels: email }, 5, true), c.type).toBeNull();
    expect(alertViolation("paid", { condition: threshold, channels: email }, 29, true)).toBeNull();
    expect(alertViolation("paid", { condition: threshold, channels: email }, 30, true)?.message).toMatch(/tối đa 30/);
  });
  it("luật theo nhóm tính là loại riêng bất kể điều kiện bên trong (không lách bằng ngưỡng)", () => {
    expect(alertViolation("free", { condition: perGroup, channels: email }, 0, true)?.code).toBe("plan_limit");
  });
  it("kênh lạ bị chặn", () => {
    expect(alertViolation("paid", { condition: threshold, channels: ["sms"] }, 0, true)?.code).toBe("plan_limit");
  });
});

describe("thông báo khác", () => {
  it("hết lượt AI trong tháng nêu số lượt và gợi ý 'Tự cài'", () => {
    const v = aiParseViolation("free");
    expect(v.code).toBe("plan_limit");
    expect(v.message).toMatch(/5 lần mỗi tháng/);
    expect(v.message).toMatch(/Tự cài/);
  });
  it("hết hạn mức email trong ngày nêu số email", () => {
    expect(mailLimitMessage("free")).toContain("30 email");
    expect(mailLimitMessage("paid")).toContain("200 email");
  });
});

describe("khoá thời gian theo giờ VN", () => {
  it("monthKeyVn: sau 17:00Z cuối tháng đã sang tháng mới theo giờ VN", () => {
    expect(monthKeyVn(new Date("2025-11-13T10:00:00Z"))).toBe("2025-11");
    expect(monthKeyVn(new Date("2025-11-30T17:30:00Z"))).toBe("2025-12");
    expect(monthKeyVn(new Date("2025-12-31T16:59:00Z"))).toBe("2025-12");
    expect(monthKeyVn(new Date("2025-12-31T17:00:00Z"))).toBe("2026-01");
  });
  it("startOfDayVn: 00:00 giờ VN của hôm nay, dạng UTC", () => {
    expect(startOfDayVn(new Date("2025-11-13T10:00:00Z"))).toBe("2025-11-12T17:00:00.000Z");
    expect(startOfDayVn(new Date("2025-11-12T17:00:00Z"))).toBe("2025-11-12T17:00:00.000Z"); // đúng nửa đêm VN
    expect(startOfDayVn(new Date("2025-11-12T16:59:59Z"))).toBe("2025-11-11T17:00:00.000Z");
  });
});

describe("hạn mức app quản lý media", () => {
  it("gói miễn phí 1 kênh + 300 MB, trả phí 5 kênh + 20 GB", () => {
    expect(PLAN_LIMITS.free).toMatchObject({ maxChannels: 1, storageBytes: 300 * 1024 * 1024 });
    expect(PLAN_LIMITS.paid).toMatchObject({ maxChannels: 5, storageBytes: 20 * 1024 ** 3 });
  });
  it("chỉ chặn khi đã đủ số kênh", () => {
    expect(channelViolation("free", 0)).toBeNull();
    expect(channelViolation("free", 1)?.code).toBe("plan_limit");
    expect(channelViolation("paid", 4)).toBeNull();
    expect(channelViolation("paid", 5)?.code).toBe("plan_limit");
  });
  it("kênh tính cho nền tảng đăng bài, không tính YouTube Analytics hay TikTok Shop", () => {
    for (const p of ["google_youtube_publish", "facebook_pages", "tiktok", "instagram", "linkedin"]) expect(isChannelProvider(p)).toBe(true);
    for (const p of ["google_youtube", "tiktok_shop", "xyz"]) expect(isChannelProvider(p)).toBe(false);
  });
  it("dung lượng: vừa đủ thì được, vượt một byte thì chặn", () => {
    const cap = PLAN_LIMITS.free.storageBytes;
    expect(storageViolation("free", cap - 10, 10)).toBeNull();
    expect(storageViolation("free", cap - 10, 11)?.code).toBe("plan_limit");
    expect(storageViolation("paid", cap, 1024)).toBeNull();
  });
  it("định dạng dung lượng", () => {
    expect(formatBytes(300 * 1024 * 1024)).toBe("300 MB");
    expect(formatBytes(5 * 1024 ** 3)).toBe("5 GB");
    expect(formatBytes(1.5 * 1024 ** 3)).toBe("1,5 GB");
  });
});

describe("sttViolation", () => {
  it("chặn khi vượt số phút của gói, còn trong hạn mức thì cho qua", async () => {
    const { sttViolation } = await import("./plan");
    expect(sttViolation("free", 50, 10)).toBeNull();
    expect(sttViolation("free", 55, 10)?.code).toBe("plan_limit");
    expect(sttViolation("paid", 590, 10)).toBeNull();
    expect(sttViolation("paid", 595, 10)?.code).toBe("plan_limit");
  });
});

describe("postsViolation", () => {
  it("chặn khi vượt số bài mỗi ngày", async () => {
    const { postsViolation } = await import("./plan");
    expect(postsViolation("free", 9, 1)).toBeNull();
    expect(postsViolation("free", 9, 2)?.code).toBe("plan_limit");
    expect(postsViolation("paid", 99, 1)).toBeNull();
  });
});
