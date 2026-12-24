import { describe, expect, it } from "vitest";
import { cutRanges, keptWords, suggestCuts, timelineOf } from "./text-edit";
import type { TWord } from "./transcript";
import { canStreamCopy, cleanOnlyArgs, buildFfmpegArgs, emptyProject, isUntouched, removeRanges, type EditSource } from "./video-edit";

/** "a b |0.5 c": mỗi từ dài 0,3 giây, cách nhau 0,05 giây, "|x" thêm quãng nghỉ x giây. */
function say(text: string): TWord[] {
  let t = 1;
  const out: TWord[] = [];
  for (const tok of text.split(" ")) {
    if (tok.startsWith("|")) {
      t += Number(tok.slice(1));
      continue;
    }
    out.push({ s: t, e: t + 0.3, t: tok });
    t += 0.35;
  }
  return out;
}
const picked = (text: string) => {
  const w = say(text);
  return suggestCuts(w).map((i) => w[i]!.t).join(" ");
};
const main: EditSource = { id: "m", file: "in.mp4", name: "a", duration: 20, width: 1920, height: 1080, kind: "video", hasAudio: true };

describe("gợi ý từ đệm và câu nói lặp", () => {
  it("bắt từ đệm, câu nói lại và câu bỏ dở, giữ lần nói sau", () => {
    expect(picked("hôm nay ờ mình nấu phở")).toBe("ờ");
    expect(picked("|0.4 à, |0.4 mình bắt đầu nhé")).toBe("à,");
    expect(picked("mình sẽ làm |0.4 mình sẽ làm món này")).toBe("mình sẽ làm");
    expect(picked("bước đầu tiên là rửa |0.6 bước đầu tiên là ngâm")).toBe("bước đầu tiên là rửa");
  });
  it("không đụng từ láy, câu hỏi và cách nói có nghĩa", () => {
    for (const t of ["mình luôn luôn dậy sớm", "vậy |0.4 à? |0.4 đúng rồi", "ừ đúng rồi", "mình thích ăn phở mình thích ăn bún"]) expect(picked(t), t).toBe("");
  });
});

describe("cắt theo từ", () => {
  const w = say("một hai ba |3 bốn");
  it("đoạn cắt không lấn sang từ đứng cạnh, không nuốt cảnh không lời dài", () => {
    const [[a, b]] = cutRanges(w, new Set([1])) as [[number, number]];
    expect(a).toBeGreaterThanOrEqual(w[0]!.e);
    expect(b).toBeLessThanOrEqual(w[2]!.s);
    expect(cutRanges(w, new Set([2]))[0]![1]).toBeCloseTo(w[2]!.e + 1);
    expect(cutRanges(w, new Set([0, 1]))).toHaveLength(1);
    expect(cutRanges(w, new Set())).toEqual([]);
  });
  it("cắt xong thì đúng các từ đó mất và mốc còn lại dời theo", () => {
    const p = removeRanges(emptyProject(main), "m", cutRanges(w, new Set([1])));
    expect(keptWords(p.clips, "m", w)).toEqual([true, false, true, true]);
    expect(timelineOf(p.clips, "m", w[1]!.s + 0.1)).toBeNull();
    expect(timelineOf(p.clips, "m", w[2]!.s)!).toBeLessThan(w[2]!.s);
    expect(canStreamCopy(p, { m: main })).toBe(true);
    expect(canStreamCopy({ ...p, precise: true }, { m: main })).toBe(false);
  });
});

describe("làm sạch âm thanh", () => {
  it("chỉ bật làm sạch thì giữ nguyên hình; có sửa khác thì lọc trong đồ thị chung", () => {
    const p = { ...emptyProject(main), cleanAudio: true };
    expect(isUntouched(p, main)).toBe(false);
    expect(cleanOnlyArgs(p, { m: main }, "o.mp4")!.join(" ")).toMatch(/-c:v copy -af highpass.*afftdn.*loudnorm/);
    expect(cleanOnlyArgs(p, { m: { ...main, hasAudio: false } }, "o.mp4")).toBeNull();
    const cut = removeRanges(p, "m", [[2, 3]]);
    expect(cleanOnlyArgs(cut, { m: main }, "o.mp4")).toBeNull();
    const g = buildFfmpegArgs(cut, { m: main }, { w: 1280, h: 720 }, { output: "o.mp4", crf: 27 }).join(" ");
    expect(g).toContain("[ac]highpass");
    expect(g).toContain("loudnorm");
    expect(g).toMatch(/-map \[al\]/);
  });
});
