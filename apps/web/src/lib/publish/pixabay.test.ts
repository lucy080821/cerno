import { describe, expect, it } from "vitest";
import { byOrientation, isPixabayCdn, parsePixabay, parsePixabayImages, pixabayUrl } from "./pixabay";

const sample = {
  totalHits: 2,
  hits: [
    {
      id: 1,
      pageURL: "https://pixabay.com/videos/id-1/",
      tags: "coffee",
      duration: 12,
      user: "a",
      videos: {
        small: { url: "https://cdn.pixabay.com/v/1_small.mp4", width: 1920, height: 1080, size: 9, thumbnail: "https://cdn.pixabay.com/v/1_small.jpg" },
        tiny: { url: "https://cdn.pixabay.com/v/1_tiny.mp4", width: 1280, height: 720, size: 3, thumbnail: "https://cdn.pixabay.com/v/1_tiny.jpg" },
      },
    },
    { id: 2, videos: { tiny: { url: "https://evil.example/x.mp4" } } },
    { id: 3, videos: { small: { url: "https://cdn.pixabay.com/v/3_small.mp4", width: 720, height: 1280 } } },
  ],
};

describe("pixabay", () => {
  it("đọc phản hồi, bỏ link ngoài CDN", () => {
    const r = parsePixabay(sample);
    expect(r.total).toBe(2);
    expect(r.hits.map((h) => h.id)).toEqual([1, 3]);
    expect(r.hits[0]!.file).toBe("https://cdn.pixabay.com/v/1_tiny.mp4");
    expect(r.hits[1]!.file).toBe("https://cdn.pixabay.com/v/3_small.mp4");
    expect(r.hits[1]!.pageUrl).toBe("https://pixabay.com/videos/id-3/");
  });
  it("chịu được dữ liệu hỏng", () => {
    expect(parsePixabay(null).hits).toEqual([]);
    expect(parsePixabay({ hits: "x" }).hits).toEqual([]);
  });
  it("chỉ nhận cdn.pixabay.com qua https", () => {
    expect(isPixabayCdn("https://cdn.pixabay.com/video/a.mp4")).toBe(true);
    expect(isPixabayCdn("http://cdn.pixabay.com/video/a.mp4")).toBe(false);
    expect(isPixabayCdn("https://cdn.pixabay.com.evil.io/a.mp4")).toBe(false);
    expect(isPixabayCdn("https://u:p@cdn.pixabay.com/a.mp4")).toBe(false);
    expect(isPixabayCdn("nope")).toBe(false);
  });
  it("lọc theo hướng", () => {
    const hits = parsePixabay(sample).hits;
    expect(byOrientation(hits, "vertical").map((h) => h.id)).toEqual([3]);
    expect(byOrientation(hits, "horizontal").map((h) => h.id)).toEqual([1]);
  });
  it("dựng link API", () => {
    const u = new URL(pixabayUrl("K", "  cà phê ", 99, "vi"));
    expect(u.searchParams.get("q")).toBe("cà phê");
    expect(u.searchParams.get("page")).toBe("20");
    expect(u.searchParams.get("safesearch")).toBe("true");
  });
});

describe("pixabay ảnh", () => {
  it("đọc ảnh, bỏ link ngoài CDN, gọi API ảnh", () => {
    const r = parsePixabayImages({
      totalHits: 2,
      hits: [
        { id: 7, tags: "sea", largeImageURL: "https://cdn.pixabay.com/photo/7_1280.jpg", webformatURL: "https://cdn.pixabay.com/photo/7_640.jpg", imageWidth: 4000, imageHeight: 3000 },
        { id: 8, largeImageURL: "https://evil.example/8.jpg" },
      ],
    });
    expect(r.hits.map((h) => h.id)).toEqual([7]);
    expect(r.hits[0]).toMatchObject({ file: "https://cdn.pixabay.com/photo/7_1280.jpg", thumb: "https://cdn.pixabay.com/photo/7_640.jpg", width: 4000, duration: 0 });
    const u = new URL(pixabayUrl("k", "sea", 1, "en", "image"));
    expect(u.pathname).toBe("/api/");
    expect(u.searchParams.get("image_type")).toBe("photo");
  });
});
