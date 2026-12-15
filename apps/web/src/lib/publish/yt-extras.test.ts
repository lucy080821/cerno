import { describe, expect, it } from "vitest";
import { NextVideo, mmss, parseClock, studioTasks, withNextLink, youtubeIdOf } from "./yt-extras";
import { postNextComment, ytMetadata } from "./publishers/youtube";
import type { PostRow } from "./publishers/types";

const ID = "dQw4w9WgXcQ";

describe("youtubeIdOf", () => {
  it.each([
    [ID, ID],
    [`https://www.youtube.com/watch?v=${ID}&t=5`, ID],
    [`youtu.be/${ID}?si=x`, ID],
    [`https://m.youtube.com/shorts/${ID}`, ID],
    ["https://example.com/watch?v=" + ID, null],
    ["không phải link", null],
  ])("%s", (input, out) => expect(youtubeIdOf(input)).toBe(out));
});

describe("withNextLink", () => {
  it("giữ nguyên khi không có link, và link không bị cắt khi mô tả quá dài", () => {
    expect(withNextLink("abc", undefined)).toBe("abc");
    const out = withNextLink("x".repeat(6000), NextVideo.parse({ videoId: ID }));
    expect(out.length).toBeLessThanOrEqual(5000);
    expect(out.endsWith(`Xem đầy đủ: https://www.youtube.com/watch?v=${ID}`)).toBe(true);
  });
});

describe("parseClock", () => {
  it("đọc mm:ss, giây thuần và h:mm:ss", () => {
    expect([parseClock("1:05"), parseClock("65"), parseClock("1:02:03"), parseClock("a")]).toEqual([65, 65, 3723, null]);
    expect(mmss(65)).toBe("1:05");
  });
});

describe("studioTasks", () => {
  it("Short chỉ có việc khi đã chọn video dài; bình luận thêm việc ghim", () => {
    expect(studioTasks("short", {})).toEqual([]);
    const t = studioTasks("short", { next: { videoId: ID, comment: true }, studio: { related: true } });
    expect(t.map((x) => [x.key, x.done])).toEqual([["related", true], ["pin", false]]);
    expect(studioTasks("short", { next: { videoId: ID, comment: false } }).map((x) => x.key)).toEqual(["related"]);
  });
  it("video dài: thẻ xếp theo giờ + end screen", () => {
    const t = studioTasks("long", { cards: [{ atSec: 90, target: "B", label: "" }, { atSec: 30, target: "A", label: "x" }], endScreen: { template: "two_videos", seconds: 10, targets: [] } });
    expect(t.map((x) => x.key)).toEqual(["cards", "endScreen"]);
    expect(t[0].detail.indexOf("0:30")).toBeLessThan(t[0].detail.indexOf("1:30"));
  });
});

describe("YouTube: link và bình luận", () => {
  const post = { title: "t", caption: "mô tả", hashtags: [], options: { next: { videoId: ID } } } as unknown as PostRow;
  it("link vào mô tả", () => expect(ytMetadata(post).snippet.description).toContain(`watch?v=${ID}`));
  it("bình luận lỗi chỉ trả ghi chú, thành công trả null", async () => {
    const next = NextVideo.parse({ videoId: ID });
    const ok = (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
    const denied = (async () => new Response("{}", { status: 403 })) as unknown as typeof fetch;
    expect(await postNextComment("v", next, "tok", ok)).toBeNull();
    expect(await postNextComment("v", next, "tok", denied)).toMatch(/kết nối lại/);
  });
});
