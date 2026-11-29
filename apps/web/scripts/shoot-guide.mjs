// Chụp ảnh hướng dẫn sử dụng. Hai bước, mỗi bước cần server đang chạy (build:web rồi start):
//   MODE=raw     chụp dashboard thật của vài mẫu (/template-preview/<id>) vào public/img/guide/raw-<id>.webp (dùng làm nền hình 05)
//   MODE=figures chụp từng hình `figure[id^=fig-]` của /guide/figures thành PNG (docs/guide) và webp (public/img/guide)
// Sau bước raw phải build lại (file mới trong public/ chỉ được phục vụ sau khi build), rồi mới chạy bước figures.
//   BASE_URL=http://127.0.0.1:3055 MODE=raw node apps/web/scripts/shoot-guide.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const sharp = require("sharp");

const here = path.dirname(fileURLToPath(import.meta.url));
const base = (process.env.BASE_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const mode = process.env.MODE ?? "figures";
const pub = path.join(here, "../public/img/guide");
const docs = path.join(here, "../../../docs/guide");
fs.mkdirSync(pub, { recursive: true });
fs.mkdirSync(docs, { recursive: true });

const browser = await chromium.launch();

if (mode === "raw") {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "vi-VN" });
  for (const id of (process.env.IDS ?? "quang-cao-da-nen-tang,youtube-kenh,website-ga4").split(",")) {
    await page.goto(`${base}/template-preview/${id}`, { waitUntil: "networkidle" });
    await page.waitForSelector("svg", { timeout: 30_000 });
    await page.waitForTimeout(2500);
    const png = await page.screenshot({ type: "png" });
    const file = path.join(pub, `raw-${id}.webp`);
    await sharp(png).resize({ width: 1280 }).webp({ quality: 86 }).toFile(file);
    console.log(`raw-${id}.webp ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
  }
} else {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, locale: "vi-VN" });
  await page.goto(`${base}/guide/figures`, { waitUntil: "networkidle" });
  // Biểu tượng "N" và hộp lỗi của server dev (nếu chụp bằng next dev) không được lọt vào ảnh.
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await page.waitForTimeout(800);
  const ids = await page.$$eval("figure[id^='fig-']", (els) => els.map((e) => e.id));
  for (const id of ids) {
    const name = id.replace(/^fig-/, "");
    const el = await page.$(`#${id}`);
    const png = await el.screenshot({ type: "png" });
    fs.writeFileSync(path.join(docs, `${name}.png`), png);
    await sharp(png).resize({ width: 1400 }).webp({ quality: 84 }).toFile(path.join(pub, `${name}.webp`));
    console.log(`${name}: png ${(png.length / 1024).toFixed(0)} KB`);
  }
}
await browser.close();
