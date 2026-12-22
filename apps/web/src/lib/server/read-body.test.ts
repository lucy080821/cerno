import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readJson, readText } from "./read-body";

const post = (body?: BodyInit) => new Request("http://x", { method: "POST", body, duplex: "half" } as RequestInit);

describe("readJson", () => {
  it("đọc JSON, giữ chữ có dấu bị cắt giữa hai gói", async () => {
    const bytes = new TextEncoder().encode('{"a":"Tiếng Việt"}');
    const stream = new ReadableStream({ start: (c) => (bytes.forEach((b) => c.enqueue(new Uint8Array([b]))), c.close()) });
    expect(await readJson(post(stream))).toEqual({ a: "Tiếng Việt" });
  });
  it("hỏng, trống hoặc quá dài thì null", async () => {
    expect(await readJson(post("{"))).toBeNull();
    expect(await readJson(post())).toBeNull();
    expect(await readJson(post(JSON.stringify("x".repeat(50))), 51)).toBeNull();
    expect(await readJson(post(JSON.stringify("x".repeat(50))), 52)).toBe("x".repeat(50));
  });
  it("body vô tận: dừng đọc khi quá ngưỡng", async () => {
    let sent = 0;
    const stream = new ReadableStream({ pull: (c) => (sent++, c.enqueue(new Uint8Array(1024).fill(97))) });
    expect(await readText(post(stream), 10_000)).toBeNull();
    expect(sent).toBeLessThan(20);
  });
});

it("route API không đọc body JSON không giới hạn", () => {
  const dir = join(__dirname, "../../app/api");
  const bad = readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith("route.ts") && /\breq(uest)?\.(json|text)\(\)/.test(readFileSync(join(dir, f), "utf8")));
  expect(bad).toEqual([]);
});
