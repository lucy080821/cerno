import { describe, expect, it } from "vitest";
import { matchColumns } from "@dashboard/schema";
import { getTemplateEntry } from "@/content/templates";
import { YT_COLUMNS } from "./api";

describe("cột YouTube khớp mẫu 'Kênh YouTube'", () => {
  it("mọi vai bắt buộc và hầu hết vai tuỳ chọn tự khớp; chỉ 'Người đăng ký mới' (số liệu riêng của chủ kênh) là không có", () => {
    const t = getTemplateEntry("youtube-kenh")!.template;
    const m = matchColumns(t.slots, YT_COLUMNS);
    expect(m.unmatched).toEqual(["nguoi_dang_ky_moi"]);
    for (const s of t.slots.filter((x) => x.required)) expect(m.mapping[s.key], s.key).toBeTruthy();
  });
});
