import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("trang hướng dẫn /guide", () => {
  const dir = __dirname;
  const pub = path.resolve(dir, "../../../public");
  const names = [...fs.readFileSync(path.join(dir, "page.tsx"), "utf8").matchAll(/IMG\("([\w-]+)"/g)].map((m) => m[1]!);

  it("mọi ảnh được dùng đều có file webp (chạy `npm run shoot:guide -w @dashboard/web` để tạo lại)", () => {
    expect(names.length).toBeGreaterThanOrEqual(9);
    const missing = names.filter((n) => !fs.existsSync(path.join(pub, "img/guide", `${n}.webp`)));
    expect(missing).toEqual([]);
  });

  it("mọi hình dựng ở /guide/figures đều có trong trang hướng dẫn", () => {
    const figs = [...fs.readFileSync(path.join(dir, "figures/page.tsx"), "utf8").matchAll(/id="fig-([\w-]+)"/g)].map((m) => m[1]!);
    const all = fs.readFileSync(path.join(dir, "../../components/guide/GuideFigures.tsx"), "utf8");
    const ids = [...all.matchAll(/id="fig-([\w-]+)"/g)].map((m) => m[1]!);
    for (const id of [...figs, ...ids]) expect(names, id).toContain(id);
  });
});
