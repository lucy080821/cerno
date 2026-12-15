import { describe, expect, it } from "vitest";
import {
  addAudio, addBroll, addImage, buildFfmpegArgs, layerOrder, moveLayer, emptyProject, flipClip, isUntouched, turnClip, turnFilters, type EditSource,
} from "./video-edit";

const main: EditSource = { id: "m", file: "in0.mp4", name: "a.mp4", duration: 10, width: 1280, height: 720, hasAudio: true, kind: "video" };
const img: EditSource = { id: "i", file: "img.jpg", name: "a.jpg", duration: 0, width: 800, height: 600, kind: "image" };
const aud: EditSource = { id: "a", file: "au.mp3", name: "m.mp3", duration: 30, width: 0, height: 0, kind: "audio" };
const sources = { m: main, i: img, a: aud };

describe("lật và xoay đoạn", () => {
  it("lật và xoay đổi đúng đoạn, xoay đủ vòng về 0", () => {
    let p = emptyProject(main);
    const id = p.clips[0]!.id;
    p = flipClip(p, id);
    expect(p.clips[0]!.flip).toBe(true);
    p = turnClip(p, id);
    p = turnClip(p, id);
    p = turnClip(p, id);
    p = turnClip(p, id);
    expect(p.clips[0]!.turn).toBe(0);
  });

  it("bộ lọc ffmpeg đúng cho lật và từng góc xoay", () => {
    expect(turnFilters({ id: "c", src: "m", in: 0, out: 1 })).toBe("");
    expect(turnFilters({ id: "c", src: "m", in: 0, out: 1, flip: true })).toBe("hflip,");
    expect(turnFilters({ id: "c", src: "m", in: 0, out: 1, turn: 90 })).toBe("transpose=1,");
    expect(turnFilters({ id: "c", src: "m", in: 0, out: 1, turn: 180 })).toBe("transpose=1,transpose=1,");
    expect(turnFilters({ id: "c", src: "m", in: 0, out: 1, turn: 270 })).toBe("transpose=2,");
  });

  it("dự án đã lật/xoay không còn được coi là chưa sửa", () => {
    const base = emptyProject(main);
    const p = flipClip(base, base.clips[0]!.id);
    expect(isUntouched(p, main)).toBe(false);
  });
});

describe("lớp ảnh và âm thanh", () => {
  it("thêm ảnh và âm thanh tại vạch, kẹp trong độ dài dải", () => {
    let p = emptyProject(main);
    const r1 = addImage(p, img, 2, 3);
    p = r1.project;
    expect(p.images).toHaveLength(1);
    expect(p.images![0]!.at).toBe(2);
    expect(p.images![0]!.dur).toBe(3);
    const r2 = addAudio(p, aud, 8);
    p = r2.project;
    expect(p.audio).toHaveLength(1);
    // Dải dài 10s, âm thanh bắt đầu ở 8s nên chỉ còn 2s.
    expect(p.audio![0]!.dur).toBe(2);
  });

  it("buildFfmpegArgs có lớp ảnh (overlay) và âm thanh (amix) khi có", () => {
    let p = emptyProject(main);
    p = addImage(p, img, 1, 2).project;
    p = addAudio(p, aud, 0).project;
    const args = buildFfmpegArgs(p, sources, { w: 640, h: 360 }, { output: "o.mp4" });
    const graph = args[args.indexOf("-filter_complex") + 1]!;
    expect(graph).toContain("overlay=0:0:enable='between(t,1,3)'");
    expect(graph).toContain("amix=inputs=2");
    expect(args).toContain("-loop");
    expect(args.join(" ")).toContain("-map [am]");
  });

  it("không có lớp mới thì lệnh giữ nguyên kiểu cũ (không amix, map [ac])", () => {
    const args = buildFfmpegArgs(emptyProject(main), sources, { w: 640, h: 360 }, { output: "o.mp4" });
    expect(args.join(" ")).toContain("-map [ac]");
    expect(args.join(" ")).not.toContain("amix");
  });
});

describe("thứ tự chồng lớp", () => {
  const br: EditSource = { id: "b", file: "br.mp4", name: "b.mp4", duration: 5, width: 640, height: 360, kind: "broll" };
  const overlayOrder = (p: ReturnType<typeof emptyProject>) =>
    buildFfmpegArgs(p, { ...sources, b: br }, { w: 1280, h: 720 }).join(" ").match(/\[(o|oi)\d+\]/g)!.filter((x, i, a) => a.indexOf(x) === i);
  it("mặc định ảnh phủ trên B-roll, đổi lớp thì đổi thứ tự phủ", () => {
    let p = emptyProject(main);
    p = addBroll(p, br, 0, 3).project;
    p = addImage(p, img, 0, 3).project;
    expect(layerOrder(p)).toEqual(["image", "broll"]);
    expect(overlayOrder(p)).toEqual(["[o0]", "[oi0]"]); // B-roll phủ trước, ảnh phủ sau = ảnh trên cùng
    p = moveLayer(p, "image", 1);
    expect(layerOrder(p)).toEqual(["broll", "image"]);
    expect(overlayOrder(p)).toEqual(["[oi0]", "[o0]"]);
  });
});
