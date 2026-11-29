import { describe, expect, it } from "vitest";
import { YouTubeError, fetchChannel, parseChannelInput, parseIsoDuration } from "./api";

const UC = "UC" + "a".repeat(22);

describe("parseChannelInput", () => {
  it("nhận @tên, mã kênh, và các dạng link kênh", () => {
    expect(parseChannelInput("@tenkenh")).toEqual({ by: "handle", value: "@tenkenh" });
    expect(parseChannelInput(UC)).toEqual({ by: "id", value: UC });
    expect(parseChannelInput("https://www.youtube.com/@ten.kenh?si=x")).toEqual({ by: "handle", value: "@ten.kenh" });
    expect(parseChannelInput("youtube.com/@abc")).toEqual({ by: "handle", value: "@abc" });
    expect(parseChannelInput(`https://m.youtube.com/channel/${UC}/videos`)).toEqual({ by: "id", value: UC });
  });
  it("từ chối link video, tên /c/, host lạ và rác (kể cả host giống youtube)", () => {
    for (const bad of ["", "   ", "https://youtu.be/abc", "https://www.youtube.com/watch?v=abc", "https://www.youtube.com/c/Ten", "https://evil.com/@abc", "https://youtube.com.evil.com/@abc", "javascript:alert(1)", "https://www.youtube.com/channel/UCshort"]) {
      expect(() => parseChannelInput(bad), bad).toThrow(YouTubeError);
    }
  });
});

describe("parseIsoDuration", () => {
  it("đổi ra giây", () => {
    expect(parseIsoDuration("PT1H2M3S")).toBe(3723);
    expect(parseIsoDuration("PT45S")).toBe(45);
    expect(parseIsoDuration("PT10M")).toBe(600);
    expect(parseIsoDuration("P0D")).toBe(0);
    expect(parseIsoDuration("P1DT1H")).toBe(90_000);
    expect(parseIsoDuration("xyz")).toBeNull();
    expect(parseIsoDuration(undefined)).toBeNull();
  });
});

function fakeFetch(pages: Record<string, unknown>) {
  const calls: string[] = [];
  const f = (async (url: string) => {
    calls.push(url);
    const u = new URL(url);
    const key = u.pathname.split("/").pop()!;
    const body = pages[key];
    if (body === undefined) return new Response("{}", { status: 404 });
    return new Response(JSON.stringify(typeof body === "function" ? (body as (u: URL) => unknown)(u) : body), { status: 200 });
  }) as unknown as typeof fetch;
  return { f, calls };
}

describe("fetchChannel", () => {
  it("ghép kênh → danh sách tải lên → thống kê video thành các dòng đúng cột", async () => {
    const { f, calls } = fakeFetch({
      channels: { items: [{ id: UC, snippet: { title: "Kênh Thử" }, contentDetails: { relatedPlaylists: { uploads: "UU1" } } }] },
      playlistItems: { items: [{ contentDetails: { videoId: "v1" } }, { contentDetails: { videoId: "v2" } }] },
      videos: {
        items: [
          { id: "v1", snippet: { title: "Video 1", publishedAt: "2026-03-05T10:00:00Z" }, statistics: { viewCount: "1234", likeCount: "50", commentCount: "7" }, contentDetails: { duration: "PT5M30S" } },
          { id: "v2", snippet: { title: "Video 2", publishedAt: "2026-04-01T00:00:00Z" }, statistics: { viewCount: "10" }, contentDetails: { duration: "PT1H" } },
        ],
      },
    });
    const d = await fetchChannel("KEY", { by: "handle", value: "@x" }, f);
    expect(d.title).toBe("Kênh Thử");
    expect(d.rows[0]).toEqual({ "Tiêu đề video": "Video 1", "Ngày đăng": "2026-03-05", "Lượt xem": 1234, "Lượt thích": 50, "Bình luận": 7, "Thời lượng (giây)": 330, "Mã video": "v1" });
    // Ẩn lượt thích / tắt bình luận: để trống chứ không phải 0.
    expect(d.rows[1]).toMatchObject({ "Lượt thích": null, "Bình luận": null, "Thời lượng (giây)": 3600 });
    expect(calls[0]).toContain("forHandle=%40x");
  });

  it("kênh không tồn tại → 404; hết hạn mức → 429; khóa sai → 503, và lỗi không lộ khóa API", async () => {
    await expect(fetchChannel("K", { by: "id", value: UC }, fakeFetch({ channels: { items: [] } }).f)).rejects.toMatchObject({ status: 404 });
    const quota = (async () => new Response(JSON.stringify({ error: { errors: [{ reason: "quotaExceeded" }] } }), { status: 403 })) as unknown as typeof fetch;
    await expect(fetchChannel("SECRETKEY", { by: "id", value: UC }, quota)).rejects.toMatchObject({ status: 429 });
    const bad = (async () => new Response(JSON.stringify({ error: { errors: [{ reason: "keyInvalid" }] } }), { status: 400 })) as unknown as typeof fetch;
    const e = (await fetchChannel("SECRETKEY", { by: "id", value: UC }, bad).catch((x) => x)) as YouTubeError;
    expect(e.status).toBe(503);
    expect(e.message).not.toContain("SECRETKEY");
  });

  it("cắt ở 500 video và báo truncated", async () => {
    const mk = (n: number) => Array.from({ length: n }, (_, i) => ({ contentDetails: { videoId: `v${i}` } }));
    const { f } = fakeFetch({
      channels: { items: [{ id: UC, snippet: { title: "K" }, contentDetails: { relatedPlaylists: { uploads: "U" } } }] },
      playlistItems: (u: URL) => ({ items: mk(50), nextPageToken: Number(u.searchParams.get("pageToken") ?? 0) + 1 || undefined }),
      videos: (u: URL) => ({ items: u.searchParams.get("id")!.split(",").map((id) => ({ id, snippet: { title: id, publishedAt: "2026-01-01T00:00:00Z" }, statistics: { viewCount: "1" }, contentDetails: { duration: "PT1M" } })) }),
    });
    const d = await fetchChannel("K", { by: "id", value: UC }, f);
    expect(d.truncated).toBe(true);
    expect(d.rows.length).toBeLessThanOrEqual(500);
  });
});
