import { describe, expect, it } from "vitest";
import {
  activeAt, addBroll, addText, appendSource, assColor, buildFfmpegArgs, canStreamCopy, streamCopy, clipStarts, emptyProject, fmtTime, isUntouched, locate, logHasAudio,
  moveClip, parseTime, projectDuration, removeClip, removeRanges, renderSize, silentRanges, splitAt, textsToAss, trimClip, type EditSource,
} from "./video-edit";

const main: EditSource = { id: "m", file: "in0.mp4", name: "a.mp4", duration: 10, width: 1080, height: 1920, hasAudio: true, kind: "video" };
const other: EditSource = { id: "o", file: "in1.mp4", name: "b.mp4", duration: 4, width: 1920, height: 1080, hasAudio: false, kind: "video" };
const br: EditSource = { id: "b", file: "br0.mp4", name: "coffee", duration: 6, width: 1280, height: 720, kind: "broll" };

describe("dải chính", () => {
  it("cắt, xoá, đổi chỗ, ghép", () => {
    let p = emptyProject(main);
    p = splitAt(p, 4);
    expect(p.clips.map((c) => [c.in, c.out])).toEqual([[0, 4], [4, 10]]);
    p = appendSource(p, other);
    expect(projectDuration(p)).toBe(14);
    expect(clipStarts(p.clips)).toEqual([0, 4, 10]);
    expect(locate(p.clips, 11)!.srcTime).toBe(1);
    p = moveClip(p, p.clips[2]!.id, -1);
    expect(p.clips.map((c) => c.src)).toEqual(["m", "o", "m"]);
    p = removeClip(p, p.clips[0]!.id);
    expect(projectDuration(p)).toBe(10);
  });
  it("không cắt sát mép, không xoá đoạn cuối cùng", () => {
    const p = emptyProject(main);
    expect(splitAt(p, 0.05)).toBe(p);
    expect(removeClip(p, p.clips[0]!.id)).toBe(p);
  });
  it("kẹp điểm vào/ra và cắt bớt chữ quá cuối", () => {
    let p = addText(emptyProject(main), 5).project;
    p = addText(p, 8).project;
    p = trimClip(p, p.clips[0]!.id, 2, 9, main.duration);
    expect(p.clips[0]).toMatchObject({ in: 2, out: 9 });
    // Dài 7 giây: chữ ở giây 5 bị cắt còn 2 giây, chữ ở giây 8 bị bỏ.
    expect(p.texts).toHaveLength(1);
    expect(p.texts[0]).toMatchObject({ at: 5, dur: 2 });
  });
  it("nhận ra dự án chưa sửa", () => {
    expect(isUntouched(emptyProject(main), main)).toBe(true);
    expect(isUntouched(splitAt(emptyProject(main), 5), main)).toBe(false);
  });
  it("B-roll không dài hơn file B-roll và dải chính", () => {
    const { project, id } = addBroll(emptyProject(main), br, 8, 5);
    const b = project.broll.find((x) => x.id === id)!;
    expect(b).toMatchObject({ at: 8, dur: 2 });
    expect(activeAt(project.broll, 9)).toHaveLength(1);
    expect(activeAt(project.broll, 7)).toHaveLength(0);
  });
});

describe("khoảng lặng", () => {
  const rate = 1000;
  // 2 giây nói, 1,5 giây im, 2 giây nói.
  const make = () => {
    const a = new Float32Array(rate * 5.5);
    for (let i = 0; i < a.length; i++) {
      const t = i / rate;
      const loud = t < 2 || t >= 3.5;
      a[i] = loud ? Math.sin(i * 0.3) * 0.5 : (Math.random() - 0.5) * 0.001;
    }
    return a;
  };
  it("tìm khoảng im, chừa lề hai bên", () => {
    const r = silentRanges(make(), rate, { pad: 0.1 });
    expect(r).toHaveLength(1);
    expect(r[0]![0]).toBeCloseTo(2.1, 1);
    expect(r[0]![1]).toBeCloseTo(3.4, 1);
  });
  it("bỏ khoảng lặng khỏi đoạn", () => {
    const p = removeRanges(emptyProject({ ...main, duration: 5.5 }), "m", [[2.1, 3.4]]);
    expect(p.clips.map((c) => [c.in, c.out])).toEqual([[0, 2.1], [3.4, 5.5]]);
  });
  it("tiếng đều đặn thì không xoá gì", () => {
    const a = new Float32Array(rate * 3).map((_, i) => Math.sin(i * 0.3) * 0.5);
    expect(silentRanges(a, rate)).toEqual([]);
  });
});

describe("xuất", () => {
  it("dựng lệnh ffmpeg: nối đoạn, bù im lặng, phủ B-roll, in chữ", () => {
    let p = appendSource(emptyProject(main), other);
    p = addBroll(p, br, 1, 2).project;
    p = addText(p, 0, "Xin chào").project;
    const args = buildFfmpegArgs(p, { m: main, o: other, b: br }, { w: 720, h: 1280 }, { assFile: "t.ass" });
    const g = args[args.indexOf("-filter_complex") + 1]!;
    expect(args.filter((a) => a === "-i")).toHaveLength(3);
    expect(g).toContain("[0:a]");
    expect(g).toContain("anullsrc");
    expect(g).toContain("concat=n=2:v=1:a=1[vc][ac]");
    expect(g).toContain("enable='between(t,1,3)'");
    expect(g).toContain("ass=t.ass:fontsdir=/fonts[vt]");
    expect(args).toContain("[vt]");
  });
  it("ASS: màu, vị trí, thoát ngoặc nhọn", () => {
    expect(assColor("#ff8000")).toBe("&H000080FF");
    const { project } = addText(emptyProject(main), 0, "a {\\b1} b");
    const ass = textsToAss(project.texts, 720, 1280);
    expect(ass).toContain("PlayResX: 720");
    expect(ass).toContain("a (\\\\b1) b");
  });
  it("kích thước chẵn, chế độ nhanh 720", () => {
    expect(renderSize(1080, 1920, "fast")).toEqual({ w: 720, h: 1280 });
    expect(renderSize(3840, 2160, "keep")).toEqual({ w: 1920, h: 1080 });
  });
  it("đọc nhật ký ffmpeg, thời gian", () => {
    expect(logHasAudio("  Stream #0:1[0x2](und): Audio: aac (LC)")).toBe(true);
    expect(logHasAudio("  Stream #0:0(und): Video: h264")).toBe(false);
    expect(parseTime("1:05.5")).toBe(65.5);
    expect(parseTime("abc")).toBeNull();
    expect(fmtTime(65.5)).toBe("1:05.5");
  });
});

describe("cắt ghép không mã hoá lại", () => {
  it("chỉ áp dụng khi chỉ cắt/ghép các nguồn giống nhau", () => {
    const S = { m: main, o: other, m2: { ...main, id: "m2", file: "in2.mp4" } };
    const p = splitAt(emptyProject(main), 4);
    expect(canStreamCopy(p, S)).toBe(true);
    expect(canStreamCopy(p, S, true)).toBe(false);
    expect(canStreamCopy(addText(p, 0).project, S)).toBe(false);
    expect(canStreamCopy(appendSource(p, other), S)).toBe(false); // khác kích thước
    expect(canStreamCopy(appendSource(p, S.m2), S)).toBe(true);
    const r = streamCopy(appendSource(p, S.m2), S, "list.txt", "o.mp4");
    expect(r.list).toContain("inpoint 4.000");
    expect(r.list).toContain("in2.mp4");
    expect(r.args).toContain("copy");
  });
});
