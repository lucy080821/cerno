import { describe, expect, it } from "vitest";
import {
  addAudio, addImage, buildFfmpegArgs, emptyProject, flipClip, isUntouched, turnClip, turnFilters, type EditSource,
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

import { moveLayer } from "./video-edit";
describe("moveLayer", () => {
  it("đổi thứ tự lớp chữ và kẹp ở hai đầu", () => {
    const p = { clips: [], broll: [], texts: [{ id: "a" }, { id: "b" }, { id: "c" }] } as never;
    const up = moveLayer(p, "text", "a", 1) as { texts: { id: string }[] };
    expect(up.texts.map((x) => x.id)).toEqual(["b", "a", "c"]);
    expect(moveLayer(p, "text", "c", 1)).toBe(p);
    expect(moveLayer(p, "text", "a", -1)).toBe(p);
  });
});
