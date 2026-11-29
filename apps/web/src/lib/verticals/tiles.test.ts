import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EN_DICT } from "@/lib/i18n";
import { VERTICALS } from "./registry";
import { appTiles } from "./tiles";

describe("bảng chọn ứng dụng", () => {
  it("có đủ ô cho mọi vertical trong registry, cộng Dashboard và Hỏi AI", () => {
    const ids = appTiles().map((t) => t.id);
    for (const v of VERTICALS) expect(ids).toContain(v.id);
    expect(ids).toContain("dashboard");
    expect(ids).toContain("ai");
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("mọi chữ hiển thị (tên, mô tả, nhãn) có bản dịch tiếng Anh", () => {
    const missing = appTiles().flatMap((t) => [t.name, t.blurb]).filter((s) => !(s in EN_DICT) && /[^\x00-\x7f]/.test(s));
    expect(missing).toEqual([]);
  });
});

describe("màu nhấn trong globals.css khớp registry", () => {
  const css = fs.readFileSync(path.join(__dirname, "../../app/globals.css"), "utf8");
  it.each(VERTICALS.filter((v) => v.id !== "ecom"))("$id", (v) => {
    const rule = css.match(new RegExp(`\\[data-vertical="${v.id}"\\]\\s*\\{([^}]*)\\}`))?.[1] ?? "";
    expect(rule.toLowerCase()).toContain(`--brand-a: ${v.accent}`);
    expect(rule.toLowerCase()).toContain(`linear-gradient(135deg, ${v.accent}`);
  });
});
