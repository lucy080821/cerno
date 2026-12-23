import { describe, expect, it } from "vitest";
import { navFor } from "./nav";
import { TOUR, placeTour } from "./tour";

describe("quick tour", () => {
  it("mỗi bước ở thanh bên trỏ tới một mục đang có", () => {
    const hrefs = navFor("social").flatMap((n) => ("href" in n ? [n.href] : []));
    const wanted = TOUR.filter((s) => s.side).map((s) => /href="([^"]+)"/.exec(s.target)![1]);
    expect(wanted.filter((h) => !hrefs.includes(h!))).toEqual([]);
    expect(wanted).toHaveLength(6);
  });

  it.each([
    ["máy tính, nút góc phải", { x: 1200, y: 60, w: 130, h: 40 }, 1360, 820],
    ["máy tính, thanh bên", { x: 20, y: 460, w: 220, h: 44 }, 1360, 820],
    ["máy tính, cuối thanh bên", { x: 20, y: 770, w: 220, h: 44 }, 1360, 820],
    ["điện thoại, trên", { x: 250, y: 190, w: 130, h: 40 }, 390, 780],
    ["điện thoại, dưới", { x: 12, y: 480, w: 230, h: 44 }, 390, 780],
  ])("khung chữ nằm trong màn hình và không che nút: %s", (_, t, W, H) => {
    const card = { w: Math.min(340, W - 32), h: 225 };
    const p = placeTour(t, W, H, card);
    expect(p.x >= 16 && p.y >= 16 && p.x + card.w <= W - 16 && p.y + card.h <= H - 16).toBe(true);
    expect(p.x + card.w <= t.x || p.x >= t.x + t.w || p.y + card.h <= t.y || p.y >= t.y + t.h).toBe(true);
  });
});
