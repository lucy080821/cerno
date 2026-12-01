import { describe, expect, it } from "vitest";
import { buildDailyRows, vnDay } from "./daily";

const snap = (day: string, subscribers: number | null, totalViews: number, videoCount = 10) => ({ day, subscribers, totalViews, videoCount });

describe("buildDailyRows", () => {
  it("tính chênh lệch so với đúng ngày liền trước, ngày đầu để trống", () => {
    const rows = buildDailyRows([snap("2026-12-02", 1010, 5300), snap("2026-12-01", 1000, 5000)]);
    expect(rows[0]).toMatchObject({ Ngày: "2026-12-01", "Người đăng ký tăng": null, "Lượt xem tăng": null });
    expect(rows[1]).toMatchObject({ Ngày: "2026-12-02", "Người đăng ký tăng": 10, "Lượt xem tăng": 300 });
  });
  it("thiếu ngày ở giữa thì không dồn nhiều ngày vào một ô", () => {
    const rows = buildDailyRows([snap("2026-12-01", 1000, 5000), snap("2026-12-04", 1030, 6000)]);
    expect(rows[1]).toMatchObject({ "Người đăng ký tăng": null, "Lượt xem tăng": null });
  });
  it("ẩn số người đăng ký thì cột đó trống nhưng lượt xem vẫn tính", () => {
    const rows = buildDailyRows([snap("2026-12-01", null, 5000), snap("2026-12-02", null, 5100)]);
    expect(rows[1]).toMatchObject({ "Người đăng ký": null, "Người đăng ký tăng": null, "Lượt xem tăng": 100 });
  });
  it("giữ chênh lệch âm (người đăng ký giảm)", () => {
    expect(buildDailyRows([snap("2026-12-01", 1000, 1), snap("2026-12-02", 990, 1)])[1]!["Người đăng ký tăng"]).toBe(-10);
  });
});

describe("vnDay", () => {
  it("lấy ngày theo giờ Việt Nam", () => {
    expect(vnDay(new Date("2026-12-01T20:00:00Z"))).toBe("2026-12-02");
    expect(vnDay(new Date("2026-12-01T16:59:00Z"))).toBe("2026-12-01");
  });
});
