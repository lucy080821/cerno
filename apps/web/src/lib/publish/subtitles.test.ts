import { describe, expect, it } from "vitest";
import { fmtClock, parseClock, activeLine, assColor, assText, assTime, linesFromTranscript, normalizeLines, parseSubtitleDoc, srtTime, styleMetrics, toAss, toSrt, wrapText, DEFAULT_SUB_STYLE, wordStarts, activeWord } from "./subtitles";

describe("phụ đề", () => {
  it("xuống dòng theo khoảng trắng", () => {
    expect(wrapText("một hai ba bốn năm sáu", 10)).toEqual(["một hai ba", "bốn năm", "sáu"]);
    expect(wrapText("siêuđộcdàikhôngcắt ngắn", 5)).toEqual(["siêuđộcdàikhôngcắt", "ngắn"]);
    expect(wrapText("   ", 10)).toEqual([]);
  });

  it("tách câu dài thành các dòng ≤ 2 dòng chữ, chia thời gian theo độ dài", () => {
    const long = "Hôm nay mình sẽ chia sẻ ba mẹo bán hàng online giúp bạn tăng doanh thu gấp đôi chỉ trong một tháng đầu tiên";
    const lines = linesFromTranscript([{ s: 0, e: 10, t: long }], 26);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.every((l) => l.t.length <= 52)).toBe(true);
    expect(lines[0].s).toBe(0);
    expect(lines[lines.length - 1].e).toBeCloseTo(10, 1);
    for (let i = 1; i < lines.length; i++) expect(lines[i].s).toBeGreaterThanOrEqual(lines[i - 1].e - 0.001);
  });

  it("giữ nguyên câu ngắn và bỏ câu trống", () => {
    const lines = linesFromTranscript([{ s: 1, e: 3, t: " Xin chào " }, { s: 3, e: 4, t: "  " }]);
    expect(lines).toEqual([{ s: 1, e: 3, t: "Xin chào" }]);
  });

  it("chuẩn hoá: sắp xếp, không chồng nhau, kẹp trong video", () => {
    const out = normalizeLines([{ s: 5, e: 9, t: "b" }, { s: 0, e: 6, t: "a" }, { s: 2, e: 2, t: "" }, { s: 50, e: 55, t: "xa" }], 10);
    expect(out.map((l) => l.t)).toEqual(["a", "b"]);
    expect(out[0].e).toBeLessThanOrEqual(out[1].s);
    expect(out[1].e).toBeLessThanOrEqual(10);
  });

  it("định dạng giờ srt và ass", () => {
    expect(srtTime(3661.5)).toBe("01:01:01,500");
    expect(assTime(3661.5)).toBe("1:01:01.50");
    expect(srtTime(-1)).toBe("00:00:00,000");
  });

  it("xuất .srt đánh số và xuống dòng", () => {
    const srt = toSrt([{ s: 0, e: 2, t: "Xin chào các bạn rất nhiều hôm nay" }, { s: 2, e: 4, t: "Tạm biệt" }], 20);
    expect(srt.startsWith("1\n00:00:00,000 --> 00:00:02,000\nXin chào các bạn rất\nnhiều hôm nay\n")).toBe(true);
    expect(srt).toContain("2\n00:00:02,000 --> 00:00:04,000\nTạm biệt");
  });

  it("màu ASS đảo thứ tự BGR", () => {
    expect(assColor("#ff8000")).toBe("&H000080FF");
    expect(assColor("#000000", 0x80)).toBe("&H80000000");
  });

  it("thoát chữ trong ass: bỏ ngoặc nhọn, không để người dùng chèn lệnh", () => {
    expect(assText("a {\\b1}b\\N c", 40)).not.toContain("{");
    expect(assText("một hai", 3)).toBe("một\\Nhai");
  });

  it("cỡ chữ theo cạnh ngắn, video dọc chừa lề dưới lớn hơn", () => {
    const portrait = styleMetrics(DEFAULT_SUB_STYLE, 1080, 1920);
    const land = styleMetrics(DEFAULT_SUB_STYLE, 1920, 1080);
    expect(portrait.fontPx).toBe(land.fontPx);
    expect(portrait.marginV).toBeGreaterThan(land.marginV);
    expect(portrait.chars).toBeLessThan(land.chars);
    expect(styleMetrics({ ...DEFAULT_SUB_STYLE, position: "middle" }, 720, 1280).alignment).toBe(5);
  });

  it("file ass có đủ phần và đúng kích thước khung", () => {
    const ass = toAss([{ s: 0, e: 2, t: "Xin chào" }], DEFAULT_SUB_STYLE, 720, 1280);
    expect(ass).toContain("PlayResX: 720");
    expect(ass).toContain("PlayResY: 1280");
    expect(ass).toContain("Dialogue: 0,0:00:00.00,0:00:02.00,Default,,0,0,0,,Xin chào");
    const box = toAss([{ s: 0, e: 2, t: "x" }], { ...DEFAULT_SUB_STYLE, box: true }, 720, 1280);
    expect(box).toMatch(/,3,\d+,0,2,/);
  });

  it("dòng đang hiện và kiểm tra tài liệu", () => {
    const lines = [{ s: 0, e: 1, t: "a" }, { s: 1, e: 2, t: "b" }];
    expect(activeLine(lines, 0.5)?.t).toBe("a");
    expect(activeLine(lines, 1)?.t).toBe("b");
    expect(activeLine(lines, 2)).toBeNull();
    expect(parseSubtitleDoc({ v: 1, lines, style: {} })?.style.size).toBe("m");
    expect(parseSubtitleDoc({ v: 2, lines, style: {} })).toBeNull();
  });

  it("đọc và hiện mốc thời gian mm:ss.s", () => {
    expect(fmtClock(75.5)).toBe("1:15.5");
    expect(fmtClock(5)).toBe("0:05.0");
    expect(parseClock("1:15.5")).toBe(75.5);
    expect(parseClock("75,5")).toBe(75.5);
    expect(parseClock("0:05")).toBe(5);
    expect(parseClock("abc")).toBeNull();
    expect(parseClock("")).toBeNull();
  });
});

describe("phụ đề nhảy màu", () => {
  const words = [{ s: 1, e: 1.2, t: "Giá" }, { s: 2, e: 2.3, t: "ship," }, { s: 2.5, e: 3, t: "rẻ." }];
  const line = { s: 1, e: 3, t: "Giá ship rẻ" };
  it("lấy mốc thật của từ, bỏ qua dấu câu", () => {
    expect(wordStarts(line, words)).toEqual([1, 2, 2.5]);
  });
  it("đã sửa chữ hoặc dời giờ thì chia theo độ dài từ", () => {
    expect(wordStarts({ ...line, t: "Phí ship rẻ" }, words)).toEqual([1, 1.667, 2.556]);
    expect(wordStarts({ s: 30, e: 32, t: "Giá ship rẻ" }, words)[0]).toBe(30);
  });
  it("chọn đúng từ đang nói", () => {
    expect([0, 1.5, 2.1, 9].map((t) => activeWord([1, 2, 2.5], t))).toEqual([0, 0, 1, 2]);
  });
  it("mỗi từ một sự kiện nối liền nhau, chỉ từ đang nói đổi màu", () => {
    const ev = toAss([line], { ...DEFAULT_SUB_STYLE, highlight: "#ffe14d" }, 720, 1280, undefined, words).split("\n").filter((l) => l.startsWith("Dialogue"));
    expect(ev.map((l) => l.split(",").slice(1, 3))).toEqual([["0:00:01.00", "0:00:02.00"], ["0:00:02.00", "0:00:02.50"], ["0:00:02.50", "0:00:03.00"]]);
    expect(ev[1]).toContain("Giá {\\1c&H4DE1FF&}ship{\\r} rẻ");
  });
  it("bản phụ đề lưu trước đây (chưa có highlight) vẫn đọc được", () => {
    const { highlight: _h, ...old } = DEFAULT_SUB_STYLE;
    expect(parseSubtitleDoc({ v: 1, lines: [], style: old })?.style.highlight).toBeNull();
  });
});
