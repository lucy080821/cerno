import { describe, expect, it } from "vitest";
import { libraryCoverPath } from "./types";

const ws = "11111111-1111-4111-8111-111111111111";
const post = (platform: string, path?: string, status = "draft", timeMs?: number) => ({ platform, status, options: { cover: { ...(path ? { path } : {}), ...(timeMs !== undefined ? { timeMs } : {}) } } });

describe("libraryCoverPath", () => {
  it("ưu tiên YouTube, bỏ bài huỷ và đường dẫn lạ", () => {
    expect(libraryCoverPath([post("tiktok", undefined, "draft", 1000), post("facebook", "11111111-1111-4111-8111-111111111111/covers/22222222-2222-4222-8222-222222222222-aaaaaaaa.jpg"), post("youtube", "11111111-1111-4111-8111-111111111111/covers/22222222-2222-4222-8222-222222222222-bbbbbbbb.jpg")], ws)).toBe("11111111-1111-4111-8111-111111111111/covers/22222222-2222-4222-8222-222222222222-bbbbbbbb.jpg");
    expect(libraryCoverPath([post("youtube", "11111111-1111-4111-8111-111111111111/covers/22222222-2222-4222-8222-222222222222-bbbbbbbb.jpg", "canceled"), post("facebook", "11111111-1111-4111-8111-111111111111/covers/22222222-2222-4222-8222-222222222222-aaaaaaaa.jpg")], ws)).toBe("11111111-1111-4111-8111-111111111111/covers/22222222-2222-4222-8222-222222222222-aaaaaaaa.jpg");
    expect(libraryCoverPath([post("youtube", "33333333-3333-4333-8333-333333333333/covers/22222222-2222-4222-8222-222222222222-cccccccc.jpg"), post("facebook", "11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.mp4")], ws)).toBeNull();
    expect(libraryCoverPath([{ platform: "youtube", status: "draft", options: null }], ws)).toBeNull();
  });
});
