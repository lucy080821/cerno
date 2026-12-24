import { describe, expect, it } from "vitest";
import { cleanChapters, withChapters } from "./chapters";
import { cleanIdeas } from "./ideas";
import { canBurn } from "./subtitles";
import { audioParts, joinParts } from "./transcript";

describe("mục lục YouTube", () => {
  const raw = { chapters: [{ at: 4, title: "Mở đầu" }, { at: 9, title: "Quá sát" }, { at: 65, title: " Chọn  gạo " }, { at: 3700, title: "Kết" }, { at: 99999, title: "Ngoài video" }, { title: "Thiếu giờ" }] };
  it("đúng luật: mốc đầu 0:00, cách nhau 10 giây, không vượt video, từ 3 mốc", () => {
    expect(cleanChapters(raw, 4000)).toEqual([{ at: 0, title: "Mở đầu" }, { at: 65, title: "Chọn gạo" }, { at: 3700, title: "Kết" }]);
    expect(cleanChapters(raw, 60)).toEqual([]);
    expect(cleanChapters("x", 60)).toEqual([]);
  });
  it("chèn trước hashtag cuối, lần sau thay đúng khối cũ, giữ phần còn lại", () => {
    const c = cleanChapters(raw, 4000);
    const one = withChapters("Mô tả\n\n#a #b", c);
    expect(one).toBe("Mô tả\n\n0:00 Mở đầu\n1:05 Chọn gạo\n1:01:40 Kết\n\n#a #b");
    expect(withChapters(one, c.map((x) => ({ ...x, title: "Mới" })))).toBe("Mô tả\n\n0:00 Mới\n1:05 Mới\n1:01:40 Mới\n\n#a #b");
    expect(withChapters("", c)).toBe("0:00 Mở đầu\n1:05 Chọn gạo\n1:01:40 Kết");
    expect(withChapters("Hẹn 7:30 tối nay", c)).toMatch(/^Hẹn 7:30 tối nay\n\n0:00/);
  });
});

describe("nghe video dài theo khúc", () => {
  it("chia 10 phút một khúc, dừng ở hạn mức, bỏ đuôi dưới 1 giây", () => {
    expect(audioParts(1500, 7200).map((p) => [p.start, p.end, p.from, p.to])).toEqual([[0, 600, 0, 603], [600, 1200, 597, 1203], [1200, 1500, 1197, 1500]]);
    expect(audioParts(9000, 7200)).toHaveLength(12);
    expect(audioParts(600.5, 7200)).toHaveLength(1);
  });
  it("từ nằm trong đoạn nghe chồng chỉ xuất hiện một lần, mốc theo giờ của video", () => {
    const [a, b] = audioParts(1200, 7200);
    const words = joinParts([
      { part: a!, words: [{ s: 1, e: 1.4, t: "đầu" }, { s: 599.6, e: 600.2, t: "giữa" }, { s: 601, e: 601.5, t: "sau" }] },
      { part: b!, words: [{ s: 2.6, e: 3.2, t: "giữa" }, { s: 4, e: 4.5, t: "sau" }] },
    ]);
    expect(words.map((w) => [w.t, w.s])).toEqual([["đầu", 1], ["giữa", 599.6], ["sau", 601]]);
  });
});

it("ý tưởng hỏng bị bỏ, thiếu dạng thì coi là Short", () => {
  expect(cleanIdeas({ ideas: [{ title: "" }, null, { title: "A", outline: ["x", "", 3] }] })).toEqual([{ title: "A", hook: "", why: "", format: "short", outline: ["x", "3"] }]);
});

it("chữ Thái, Trung, Nhật, Hàn không in được vào video", () => {
  expect(canBurn([{ t: "Xin chào ¿qué?" }])).toBe(true);
  for (const t of ["你好", "こんにちは", "안녕", "สวัสดี"]) expect(canBurn([{ t }]), t).toBe(false);
});
