import { describe, expect, it } from "vitest";
import { addText, buildFfmpegArgs, clipLen, clipStarts, emptyProject, locate, projectDuration, setTransition, splitAt, textsToAss, type EditSource } from "./video-edit";

const src: EditSource = { id: "s1", name: "a.mp4", duration: 20, width: 720, height: 1280, hasAudio: true } as EditSource;

function three() {
  let p = emptyProject(src);
  p = splitAt(p, 4)!;
  p = splitAt(p, 10)!;
  return p;
}

describe("chuyển cảnh", () => {
  it("đoạn đầu nhận chuyển cảnh mở đầu: không đổi độ dài, xfade từ khung đen", () => {
    const one = emptyProject(src);
    const p = setTransition(one, one.clips[0]!.id, { kind: "circleopen", dur: 1 });
    expect(projectDuration(p)).toBe(projectDuration(one));
    const a = buildFfmpegArgs(p, { s1: src }, { w: 720, h: 1280 }).join(" ");
    expect(a).toContain("color=c=black:s=720x1280");
    expect(a).toContain("xfade=transition=circleopen:duration=1:offset=0");
    expect(buildFfmpegArgs(one, { s1: src }, { w: 720, h: 1280 }).join(" ")).not.toContain("xfade");
  });
  it("dải ngắn đi đúng phần chồng và locate theo mốc mới", () => {
    let p = three();
    const total = projectDuration(p);
    p = setTransition(p, p.clips[1]!.id, { kind: "fade", dur: 1 });
    expect(projectDuration(p)).toBeCloseTo(total - 1, 3);
    expect(clipStarts(p.clips)[1]).toBeCloseTo(clipLen(p.clips[0]!) - 1, 3);
    expect(locate(p.clips, clipStarts(p.clips)[1]! + 0.2)!.index).toBe(1);
  });
  it("giới hạn bằng nửa đoạn ngắn hơn", () => {
    let p = three();
    p = setTransition(p, p.clips[1]!.id, { kind: "fade", dur: 2 });
    expect(clipStarts(p.clips)[1]).toBeCloseTo(2, 3);
    p = setTransition(p, p.clips[1]!.id, null);
    expect(clipStarts(p.clips)[1]).toBe(4);
  });
  it("ffmpeg dùng xfade + acrossfade, không có thì vẫn concat", () => {
    let p = three();
    const plain = buildFfmpegArgs(p, { s1: src }, { w: 720, h: 1280 }).join(" ");
    expect(plain).not.toContain("xfade");
    p = setTransition(p, p.clips[1]!.id, { kind: "slideleft", dur: 1 });
    const a = buildFfmpegArgs(p, { s1: src }, { w: 720, h: 1280 }).join(" ");
    expect(a).toContain("xfade=transition=slideleft:duration=1:offset=");
    expect(a).toContain("acrossfade=d=1");
    expect(a).toContain("[vc]");
  });
});

describe("chữ nghệ thuật", () => {
  it("thêm chữ theo kiểu và ASS có kiểu riêng", () => {
    const p = three();
    const { project } = addText(p, 1, "Xin chào", "neon");
    expect(project.texts[0]!.art).toBe("neon");
    const ass = textsToAss(project.texts, 720, 1280);
    expect(ass).toContain("\\blur");
    const plain = textsToAss(addText(p, 1).project.texts, 720, 1280);
    expect(plain).not.toContain("\\blur");
  });
});
