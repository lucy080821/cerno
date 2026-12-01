import { describe, expect, it } from "vitest";
import { AnalyticsError, DAILY_AN_COLUMNS, TRAFFIC_COLUMNS, buildDailyAnalytics, buildVideoAnalytics, queryReport, fetchVideoMeta } from "./analytics";

const channel = {
  headers: ["day", "views", "estimatedMinutesWatched", "averageViewDuration", "averageViewPercentage", "subscribersGained", "subscribersLost", "likes", "comments", "shares"],
  rows: [
    ["2026-11-02", 200, 400.26, 120.04, 41.55, 5, 2, 10, 3, 1],
    ["2026-11-01", 100, 150, 90, 35, 3, 0, 4, 0, 0],
  ] as (string | number | null)[][],
};
const traffic = {
  headers: ["day", "insightTrafficSourceType", "views"],
  rows: [
    ["2026-11-01", "YT_SEARCH", 40],
    ["2026-11-01", "RELATED_VIDEO", 30],
    ["2026-11-01", "SUBSCRIBER", 10],
    ["2026-11-01", "NOTIFICATION", 5],
    ["2026-11-01", "SOMETHING_NEW", 15],
  ] as (string | number | null)[][],
};

describe("buildDailyAnalytics", () => {
  const rows = buildDailyAnalytics(channel, traffic);
  it("sắp ngày tăng dần và tính người đăng ký ròng, làm tròn số lẻ", () => {
    expect(rows.map((r) => r["Ngày"])).toEqual(["2026-11-01", "2026-11-02"]);
    expect(rows[1]).toMatchObject({ "Lượt xem": 200, "Thời gian xem (phút)": 400.3, "Thời lượng xem trung bình (giây)": 120, "Tỷ lệ xem trung bình (%)": 41.6, "Người đăng ký ròng": 3 });
  });
  it("xoay nguồn truy cập thành cột, gom loại lạ vào Nguồn khác, tổng khớp lượt xem", () => {
    expect(rows[0]).toMatchObject({
      "Lượt xem từ Tìm kiếm YouTube": 40,
      "Lượt xem từ Video đề xuất": 30,
      "Lượt xem từ Duyệt và Trang chủ": 15,
      "Lượt xem từ Shorts": 0,
      "Lượt xem từ Nguồn khác": 15,
    });
    const sum = TRAFFIC_COLUMNS.reduce((n, c) => n + Number(rows[0]![c]), 0);
    expect(sum).toBe(100);
  });
  it("ngày không có báo cáo nguồn truy cập thì để trống chứ không phải 0", () => {
    expect(rows[1]!["Lượt xem từ Tìm kiếm YouTube"]).toBeNull();
  });
  it("mọi dòng có đủ các cột đã khai báo", () => {
    for (const r of rows) for (const c of DAILY_AN_COLUMNS) expect(r, c.name).toHaveProperty(c.name);
  });
  it("bỏ dòng ngày hỏng và chịu được phản hồi rỗng", () => {
    expect(buildDailyAnalytics({ headers: ["day", "views"], rows: [["xxx", 1]] }, { headers: [], rows: [] })).toEqual([]);
    expect(buildDailyAnalytics({ headers: [], rows: [] }, { headers: [], rows: [] })).toEqual([]);
  });
});

describe("buildVideoAnalytics", () => {
  const report = { headers: ["video", "views", "estimatedMinutesWatched", "averageViewDuration", "averageViewPercentage", "subscribersGained", "likes", "comments", "shares"], rows: [["v1", 500, 80, 30, 50, 7, 20, 2, 1], ["v2", 5, null, null, null, null, null, null, null]] as (string | number | null)[][] };
  it("ghép tiêu đề; video không tra được tiêu đề dùng mã", () => {
    const rows = buildVideoAnalytics(report, new Map([["v1", { title: "Video Một", publishedAt: "2026-10-01" }]]));
    expect(rows[0]).toMatchObject({ "Tiêu đề video": "Video Một", "Ngày đăng": "2026-10-01", "Lượt xem": 500, "Người đăng ký mới": 7 });
    expect(rows[1]).toMatchObject({ "Tiêu đề video": "v2", "Ngày đăng": null, "Thời gian xem (phút)": null });
  });
});

describe("queryReport", () => {
  const ok = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
  it("đọc tiêu đề cột + dòng và gửi token ở header, không để trên URL", async () => {
    let url = "";
    let auth = "";
    const f = (async (u: string, init: RequestInit) => {
      url = u;
      auth = String((init.headers as Record<string, string>).authorization);
      return new Response(JSON.stringify({ columnHeaders: [{ name: "day" }, { name: "views" }], rows: [["2026-11-01", 5]] }), { status: 200 });
    }) as unknown as typeof fetch;
    const r = await queryReport("TOK", { startDate: "2026-11-01", endDate: "2026-11-02", metrics: ["views"], dimensions: ["day"] }, f);
    expect(r).toEqual({ headers: ["day", "views"], rows: [["2026-11-01", 5]] });
    expect(url).toContain("ids=channel%3D%3DMINE");
    expect(url).not.toContain("TOK");
    expect(auth).toBe("Bearer TOK");
  });
  it("map mã lỗi: 401 revoked, 403/429/5xx thành AnalyticsError không lộ token", async () => {
    const p = { startDate: "a", endDate: "b", metrics: ["views"] };
    await expect(queryReport("T", p, ok({}, 401))).rejects.toMatchObject({ code: "revoked" });
    await expect(queryReport("T", p, ok({}, 403))).rejects.toMatchObject({ status: 403 });
    await expect(queryReport("T", p, ok({}, 429))).rejects.toMatchObject({ status: 429 });
    const e = (await queryReport("SECRET", p, ok({ error: "SECRET" }, 500)).catch((x) => x)) as AnalyticsError;
    expect(e.status).toBe(502);
    expect(e.message).not.toContain("SECRET");
  });
});

describe("fetchVideoMeta", () => {
  it("lấy tiêu đề; lỗi mạng thì bỏ qua thay vì làm hỏng đồng bộ", async () => {
    const f = (async () => new Response(JSON.stringify({ items: [{ id: "v1", snippet: { title: "A", publishedAt: "2026-01-02T00:00:00Z" } }] }), { status: 200 })) as unknown as typeof fetch;
    expect((await fetchVideoMeta("T", ["v1"], f)).get("v1")).toEqual({ title: "A", publishedAt: "2026-01-02" });
    const boom = (async () => {
      throw new Error("net");
    }) as unknown as typeof fetch;
    expect((await fetchVideoMeta("T", ["v1"], boom)).size).toBe(0);
  });
});
