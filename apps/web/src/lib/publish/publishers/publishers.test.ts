import { describe, expect, it } from "vitest";
import { facebookPublisher, fbFailure, reelState } from "./facebook";
import { planChunks, tiktokPublisher, ttFailure, ttStatus } from "./tiktok";
import type { PostRow, VideoRow, VideoSource } from "./types";
import { listYoutubeCategories, listYoutubePlaylists, nextQuotaReset, youtubePublisher, ytFailure, ytMetadata } from "./youtube";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

function post(p: Partial<PostRow> = {}): PostRow {
  return {
    id: "p1", workspace_id: "w", video_id: "v", platform: "youtube", connection_id: "c", title: "Video hay", caption: "Mô tả", hashtags: ["review"],
    options: {}, consent_at: null, scheduled_at: null, status: "publishing", publish_ref: null, remote_id: null, remote_url: null, attempts: 1, ...p,
  };
}
const video: VideoRow = { id: "v", title: "Video", storage_path: "w/v.mp4", size_bytes: 20, mime: "video/mp4", duration_sec: 30 };
const file = (size = 20): VideoSource => ({ size, mime: "video/mp4", signedUrl: async () => "https://signed.example/v.mp4", read: async (a, b) => new Uint8Array(b - a) });

type Call = { url: string; init?: RequestInit };
function fake(handler: (url: string, init: RequestInit | undefined, n: number) => Response) {
  const calls: Call[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return handler(url, init, calls.length);
  }) as unknown as typeof fetch;
  return { f, calls };
}
const env = { META_GRAPH_VERSION: "v25.0" };

describe("YouTube", () => {
  it("hạn mức đặt lại sau 08:10 UTC kế tiếp", () => {
    expect(new Date(nextQuotaReset(Date.UTC(2026, 11, 7, 3))).toISOString()).toBe("2026-12-07T08:10:00.000Z");
    expect(new Date(nextQuotaReset(Date.UTC(2026, 11, 7, 9))).toISOString()).toBe("2026-12-08T08:10:00.000Z");
  });
  it("phân loại lỗi: hết token / hết hạn mức / thiếu quyền / tạm thời", () => {
    expect(ytFailure(401, null)).toMatchObject({ auth: true, retryable: true });
    const q = ytFailure(403, { error: { errors: [{ reason: "quotaExceeded" }] } }, Date.UTC(2026, 11, 7, 3));
    expect(q).toMatchObject({ retryable: true, retryAt: Date.UTC(2026, 11, 7, 8, 10) });
    expect(ytFailure(403, { error: { errors: [{ reason: "youtubeSignupRequired" }] } })).toMatchObject({ retryable: false });
    expect(ytFailure(503, null)).toMatchObject({ retryable: true });
    expect(ytFailure(400, { error: { message: "bad" } })).toMatchObject({ retryable: false });
  });
  it("metadata gộp hashtag vào tags + mô tả, cắt tiêu đề 100 ký tự", () => {
    const m = ytMetadata(post({ title: "x".repeat(150), options: { tags: ["a"], privacy: "public" } }));
    expect(m.snippet.title).toHaveLength(100);
    expect(m.snippet.tags).toEqual(["a", "review"]);
    expect(m.snippet.description).toBe("Mô tả\n\n#review");
    expect(ytMetadata(post({ caption: "Dòng 1\nDòng 2\n\nĐoạn mới" })).snippet.description).toBe("Dòng 1\nDòng 2\n\nĐoạn mới\n\n#review");
    expect(m.status.privacyStatus).toBe("public");
  });
  it("tải lên resumable thành công, báo khi YouTube ép riêng tư", async () => {
    const { f, calls } = fake((url, init) => {
      if (init?.method === "POST") return new Response(null, { status: 200, headers: { location: "https://upload.example/session" } });
      return json({ id: "abc", status: { privacyStatus: "private" } });
    });
    const r = await youtubePublisher.publish({ post: post({ options: { privacy: "public" } }), video, accessToken: "t", file: file(), env, f });
    expect(r).toMatchObject({ state: "published", remoteId: "abc", url: "https://www.youtube.com/shorts/abc" });
    expect(r.state === "published" && r.notice).toBeTruthy();
    expect(calls[1]!.init?.headers).toMatchObject({ "content-range": "bytes 0-19/20" });
  });
  it("thêm vào playlist đã chọn sau khi đăng; lỗi quyền chỉ thành ghi chú, bài vẫn đã đăng", async () => {
    const PL = "PLabcdefghijk1234";
    const ok = fake((url, init) => {
      if (url.includes("uploadType=resumable")) return new Response(null, { status: 200, headers: { location: "https://upload.example/session" } });
      if (url.includes("playlistItems")) return json({ id: "item" });
      return json({ id: "abc", status: { privacyStatus: "public" } });
    });
    const r = await youtubePublisher.publish({ post: post({ options: { playlistId: PL } }), video, accessToken: "t", file: file(), env, f: ok.f });
    expect(r).toMatchObject({ state: "published", remoteId: "abc" });
    const call = ok.calls.find((c) => c.url.includes("playlistItems"))!;
    expect(JSON.parse(String(call.init?.body))).toEqual({ snippet: { playlistId: PL, resourceId: { kind: "youtube#video", videoId: "abc" } } });
    expect(r.state === "published" && r.notice).toBeNull();

    const denied = fake((url) => {
      if (url.includes("uploadType=resumable")) return new Response(null, { status: 200, headers: { location: "https://upload.example/session" } });
      if (url.includes("playlistItems")) return json({ error: { code: 403 } }, 403);
      return json({ id: "abc", status: { privacyStatus: "public" } });
    });
    const r2 = await youtubePublisher.publish({ post: post({ options: { playlistId: PL } }), video, accessToken: "t", file: file(), env, f: denied.f });
    expect(r2).toMatchObject({ state: "published", remoteId: "abc" });
    expect(r2.state === "published" && r2.notice).toMatch(/playlist/);

    const none = fake((url) => (url.includes("uploadType=resumable") ? new Response(null, { status: 200, headers: { location: "https://upload.example/session" } }) : json({ id: "abc" })));
    await youtubePublisher.publish({ post: post(), video, accessToken: "t", file: file(), env, f: none.f });
    expect(none.calls.some((c) => c.url.includes("playlistItems"))).toBe(false);
  });
  it("đọc playlist (nhiều trang) và danh mục đặt được; lỗi quyền báo kết nối lại", async () => {
    let n = 0;
    const { f } = fake((url) => {
      if (url.includes("/playlists")) {
        n++;
        return n === 1 ? json({ items: [{ id: "PL1", snippet: { title: "Một" } }], nextPageToken: "x" }) : json({ items: [{ id: "PL2", snippet: { title: "Hai" } }] });
      }
      return json({ items: [{ id: "22", snippet: { title: "Mọi người và blog", assignable: true } }, { id: "30", snippet: { title: "Phim", assignable: false } }, { id: "abc", snippet: { title: "x", assignable: true } }] });
    });
    expect(await listYoutubePlaylists("t", f)).toEqual({ playlists: [{ id: "PL1", title: "Một" }, { id: "PL2", title: "Hai" }] });
    expect(await listYoutubeCategories("t", f)).toEqual([{ id: "22", title: "Mọi người và blog" }]);
    const denied = fake(() => json({ error: {} }, 403));
    expect(await listYoutubePlaylists("t", denied.f)).toMatchObject({ needsReconnect: true });
    expect(await listYoutubeCategories("t", denied.f)).toBeNull();
  });
  it("token hết hạn khi mở phiên → auth", async () => {
    const { f } = fake(() => json({ error: { code: 401 } }, 401));
    expect(await youtubePublisher.publish({ post: post(), video, accessToken: "t", file: file(), env, f })).toMatchObject({ state: "failed", auth: true });
  });
  it("thiếu tiêu đề thì không gọi API", async () => {
    const { f, calls } = fake(() => json({}));
    expect(await youtubePublisher.publish({ post: post({ title: "  " }), video, accessToken: "t", file: file(), env, f })).toMatchObject({ retryable: false });
    expect(calls).toHaveLength(0);
  });
});

describe("Facebook Reels", () => {
  it("phân loại lỗi Graph", () => {
    expect(fbFailure(400, { error: { code: 190 } })).toMatchObject({ auth: true });
    expect(fbFailure(400, { error: { code: 4 } })).toMatchObject({ retryable: true });
    expect(fbFailure(400, { error: { code: 200 } })).toMatchObject({ retryable: false });
    expect(fbFailure(400, { error: { is_transient: true } }, "vid")).toMatchObject({ retryable: true, publishRef: "vid" });
  });
  it("trạng thái Reel", () => {
    expect(reelState("v1", { status: { publishing_phase: { status: "complete" } }, permalink_url: "/reel/1" })).toMatchObject({ state: "published", url: "https://www.facebook.com/reel/1" });
    expect(reelState("v1", { status: { video_status: "error" } })).toMatchObject({ state: "failed", retryable: false, publishRef: "v1" });
    expect(reelState("v1", { status: { uploading_phase: { status: "in_progress" } } })).toMatchObject({ state: "processing" });
  });
  it("start → rupload bằng file_url → finish; lỗi sau start luôn giữ video_id", async () => {
    const { f, calls } = fake((url) => {
      if (url.includes("rupload")) return json({ success: true });
      if (calls.length === 1) return json({ video_id: "V1" });
      return json({ success: true });
    });
    const r = await facebookPublisher.publish({ post: post({ platform: "facebook" }), video, accessToken: "PT", accountId: "PAGE", file: file(), env, f });
    expect(r).toMatchObject({ state: "processing", publishRef: "V1" });
    expect(calls[0]!.url).toBe("https://graph.facebook.com/v25.0/PAGE/video_reels");
    expect(calls[1]!.init?.headers).toMatchObject({ file_url: "https://signed.example/v.mp4" });

    const bad = fake((url, _i, n) => (n === 1 ? json({ video_id: "V2" }) : json({ error: { code: 1, message: "x" } }, 400)));
    expect(await facebookPublisher.publish({ post: post({ platform: "facebook" }), video, accessToken: "PT", accountId: "PAGE", file: file(), env, f: bad.f })).toMatchObject({ state: "failed", publishRef: "V2" });
  });
});

describe("Số liệu Facebook", () => {
  const run = (views: (url: string) => Response, ref = "1") =>
    facebookPublisher.fetchStats!({
      posts: [{ remote_id: "1", publish_ref: ref } as PostRow],
      accessToken: "t",
      env: {},
      f: (async (u: string | URL | Request) => {
        const url = String(u);
        if (url.includes("video_insights")) return views(url);
        return Response.json(url.includes("likes.") ? { likes: { summary: { total_count: 5 } } } : { comments: { summary: { total_count: 2 } } });
      }) as typeof fetch,
    });
  it("thiếu quyền xem lượt xem vẫn có thích và bình luận", async () => {
    const out = await run(() => Response.json({ error: { code: 200, message: "read_insights" } }, { status: 403 }));
    expect(out.get("1")).toEqual({ views: undefined, likes: 5, comments: 2 });
  });
  it("video dài: ưu tiên chỉ số Reel, không có thì lấy chỉ số video thường", async () => {
    const only = (metric: string) => (url: string) => Response.json({ data: url.includes(metric) ? [{ name: metric, values: [{ value: 7 }] }] : [] });
    expect((await run(only("blue_reels_play_count"), "v:1")).get("1")?.views).toBe(7);
    expect((await run(only("total_video_views"), "v:1")).get("1")?.views).toBe(7);
  });
  it("đủ quyền thì có lượt xem; lỗi tạm thời thì giữ số cũ", async () => {
    expect((await run(() => Response.json({ data: [{ name: "blue_reels_play_count", values: [{ value: 9 }] }] }))).get("1")?.views).toBe(9);
    expect((await run(() => new Response("", { status: 500 }))).size).toBe(0);
  });
});

describe("TikTok", () => {
  it("chia đoạn 5–64 MB, đoạn cuối gộp phần dư, file nhỏ gửi một lần", () => {
    const MB = 1024 * 1024;
    expect(planChunks(3 * MB)).toEqual({ chunkSize: 3 * MB, total: 1 });
    expect(planChunks(7 * MB)).toEqual({ chunkSize: 7 * MB, total: 1 });
    expect(planChunks(13_223_284)).toEqual({ chunkSize: 13_223_284, total: 1 });
    expect(planChunks(20 * MB)).toEqual({ chunkSize: 10 * MB, total: 2 });
    expect(planChunks(25 * MB)).toEqual({ chunkSize: 10 * MB, total: 2 });
    expect(planChunks(30 * MB)).toEqual({ chunkSize: 10 * MB, total: 3 });
  });
  it("phân loại lỗi TikTok", () => {
    expect(ttFailure(401, "access_token_invalid", undefined)).toMatchObject({ auth: true });
    expect(ttFailure(400, "unaudited_client_can_only_post_to_private_accounts", undefined)).toMatchObject({ retryable: false });
    expect(ttFailure(400, "spam_risk_too_many_posts", undefined)).toMatchObject({ retryable: true });
    expect(ttFailure(429, undefined, undefined, "pid")).toMatchObject({ retryable: true, publishRef: "pid" });
  });
  it("trạng thái đăng", () => {
    expect(ttStatus("pid", { status: "PUBLISH_COMPLETE", publicaly_available_post_id: [123] }, "shop")).toMatchObject({ state: "published", remoteId: "123", url: "https://www.tiktok.com/@shop/video/123" });
    expect(ttStatus("pid", { status: "FAILED", fail_reason: "file_format_check_failed" })).toMatchObject({ state: "failed", retryable: false });
    expect(ttStatus("pid", { status: "PROCESSING_UPLOAD" })).toMatchObject({ state: "processing" });
  });

  const info = (opts: string[], max = 60) => json({ data: { privacy_level_options: opts, max_video_post_duration_sec: max, creator_username: "shop" }, error: { code: "ok" } });
  const tt = (o: Record<string, unknown>, consent = true) => post({ platform: "tiktok", consent_at: consent ? "2026-12-07T00:00:00Z" : null, options: o });

  it("không có đồng ý hoặc chưa chọn quyền xem thì không gọi API", async () => {
    const { f, calls } = fake(() => info(["SELF_ONLY"]));
    expect(await tiktokPublisher.publish({ post: tt({ privacy_level: "SELF_ONLY" }, false), video, accessToken: "t", file: file(), env, f })).toMatchObject({ retryable: false });
    expect(await tiktokPublisher.publish({ post: tt({}), video, accessToken: "t", file: file(), env, f })).toMatchObject({ retryable: false });
    expect(calls).toHaveLength(0);
  });
  it("quyền xem không có trong creator_info (app chưa duyệt) → lỗi không thử lại", async () => {
    const { f } = fake(() => info(["SELF_ONLY"]));
    expect(await tiktokPublisher.publish({ post: tt({ privacy_level: "PUBLIC_TO_EVERYONE" }), video, accessToken: "t", file: file(), env, f })).toMatchObject({ state: "failed", retryable: false });
  });
  it("video dài hơn mức TikTok cho phép", async () => {
    const { f } = fake(() => info(["SELF_ONLY"], 15));
    const r = await tiktokPublisher.publish({ post: tt({ privacy_level: "SELF_ONLY" }), video, accessToken: "t", file: file(), env, f });
    expect(r).toMatchObject({ state: "failed", retryable: false });
  });
  it("init FILE_UPLOAD → PUT → processing kèm publish_id", async () => {
    const { f, calls } = fake((url) => {
      if (url.includes("creator_info")) return info(["SELF_ONLY"]);
      if (url.includes("video/init")) return json({ data: { publish_id: "PID", upload_url: "https://up.example/x" }, error: { code: "ok" } });
      return new Response(null, { status: 201 });
    });
    const r = await tiktokPublisher.publish({ post: tt({ privacy_level: "SELF_ONLY", disable_comment: true }), video, accessToken: "t", file: file(), env, f });
    expect(r).toMatchObject({ state: "processing", publishRef: "PID" });
    const body = JSON.parse(String(calls[1]!.init?.body));
    expect(body.source_info).toEqual({ source: "FILE_UPLOAD", video_size: 20, chunk_size: 20, total_chunk_count: 1 });
    expect(body.post_info).toMatchObject({ privacy_level: "SELF_ONLY", disable_comment: true, title: "Mô tả\n\n#review" });
    expect(calls[2]!.init?.method).toBe("PUT");
  });
  it("có link công khai → PULL_FROM_URL, không PUT; TikTok không tải được thì thử lại từ đầu", async () => {
    const { f, calls } = fake((url) => (url.includes("creator_info") ? info(["SELF_ONLY"]) : json({ data: { publish_id: "PID" }, error: { code: "ok" } })));
    const url = "https://cerno.cloud/api/publish/media/a.b";
    const r = await tiktokPublisher.publish({ post: tt({ privacy_level: "SELF_ONLY" }), video, accessToken: "t", file: { ...file(), publicUrl: async () => url }, env, f });
    expect(r).toMatchObject({ state: "processing", publishRef: "PID" });
    expect(calls).toHaveLength(2);
    expect(JSON.parse(String(calls[1]!.init?.body)).source_info).toEqual({ source: "PULL_FROM_URL", video_url: url });
    expect(ttStatus("PID", { status: "FAILED", fail_reason: "video_pull_failed" })).toMatchObject({ retryable: true, restart: true });
  });
});

import { cleanTags } from "./youtube";
describe("cleanTags", () => {
  it("bỏ ký tự cấm, trùng, và giữ tổng ≤ 500", () => {
    expect(cleanTags(["#a<b>", "a b", "a b", "x,y", ""])).toEqual(["a b", "x y"]);
    const many = Array.from({ length: 30 }, (_, i) => `tag${i}`.padEnd(40, "x"));
    const out = cleanTags(many);
    expect(out.join(",").length).toBeLessThanOrEqual(500);
    expect(out.length).toBeLessThan(30);
  });
});

import { contentIssues, splitPostError } from "../types";
describe("contentIssues", () => {
  const base = { platform: "youtube" as const, title: "t", options: {}, caption: "", hashtags: [] as string[] };
  it("báo caption + hashtag vượt giới hạn", () => {
    expect(contentIssues({ ...base, platform: "facebook", caption: "a".repeat(2200), hashtags: ["x"] })).toHaveLength(1);
    expect(contentIssues({ ...base, platform: "facebook", caption: "a".repeat(2200) })).toHaveLength(0);
  });
  it("YouTube: quá 15 hashtag hoặc tag quá 500 ký tự", () => {
    expect(contentIssues({ ...base, hashtags: Array.from({ length: 16 }, (_, i) => `h${i}`) }).length).toBeGreaterThan(0);
    expect(contentIssues({ ...base, options: { tags: Array.from({ length: 20 }, (_, i) => `tag${i}`.padEnd(40, "x")) } })).toHaveLength(1);
  });
});

it("lỗi không đăng được kèm lỗi gốc của nền tảng", () => {
  const r = ytFailure(400, { error: { message: "The request metadata specifies invalid video keywords.", errors: [{ reason: "invalidTags" }] } }) as { message: string };
  expect(r.message).toContain("Nguyên nhân: Từ khoá (thẻ) không hợp lệ");
  expect((ytFailure(403, { error: { errors: [{ reason: "forbidden" }] } }) as { message: string }).message).toContain("[Lỗi gốc: 403 · forbidden]");
});

it("splitPostError tách lại đúng các phần rawErr đã ghép", () => {
  const m = (ttFailure(403, "unaudited_client_can_only_post_to_private_accounts", "See https://x.y/") as { message: string }).message;
  const e = splitPostError(m);
  expect(e.text).toMatch(/^App Cerno chưa được TikTok duyệt.*'Chỉ mình tôi'\.$/);
  expect(e.raw).toBe("403 · unaudited_client_can_only_post_to_private_accounts · See https://x.y/");
  expect(splitPostError("Hỏng. Nguyên nhân: Trùng bài. [Lỗi gốc: 400 · bị cắ")).toEqual({ text: "Hỏng.", cause: "Trùng bài", raw: "400 · bị cắ" });
  expect(splitPostError("Lỗi mạng.")).toEqual({ text: "Lỗi mạng.", cause: null, raw: null });
});
