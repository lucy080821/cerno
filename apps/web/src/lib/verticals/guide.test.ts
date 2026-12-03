import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { VERTICAL_GUIDE } from "./guide";
import { VERTICALS } from "./registry";

const pub = path.resolve(__dirname, "../../../public/img/guide");

describe("hướng dẫn riêng từng subdomain", () => {
  it("mỗi vertical có hướng dẫn, tiêu đề khác nhau, đủ bước", () => {
    expect(new Set(VERTICALS.map((v) => VERTICAL_GUIDE[v.id].title)).size).toBe(VERTICALS.length);
    for (const v of VERTICALS) expect(VERTICAL_GUIDE[v.id].steps.length, v.id).toBeGreaterThanOrEqual(5);
  });
  it("mọi ảnh được nhắc tới đều có file webp", () => {
    for (const v of VERTICALS) for (const s of VERTICAL_GUIDE[v.id].steps) if (s.image) expect(fs.existsSync(path.join(pub, `${s.image.name}.webp`)), `${v.id} ${s.image.name}`).toBe(true);
  });
  it("hướng dẫn của subdomain không bán hàng không nhắc tới đơn hàng, giá vốn, phí sàn", () => {
    for (const v of VERTICALS.filter((x) => x.id !== "ecom")) {
      const text = JSON.stringify(VERTICAL_GUIDE[v.id]).replace(/Chi phí quảng cáo có vào lãi từng đơn[^"]*"[^}]*}/, "");
      expect(text, v.id).not.toMatch(/giá vốn|phí sàn|Shopee Ads.*đơn hàng/i);
    }
  });
  it("tên cột trong bảng khớp nhãn các vai của mẫu dashboard", async () => {
    const { TEMPLATES } = await import("@/content/templates");
    const labels = new Set(TEMPLATES.flatMap((e) => e.template.slots.map((s) => s.label)));
    for (const v of VERTICALS) for (const c of VERTICAL_GUIDE[v.id].columns) for (const [name] of c.rows) expect(labels.has(name), `${v.id} ${name}`).toBe(true);
  });
});
