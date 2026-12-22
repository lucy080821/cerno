import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { runMailOptions } = await import("./mail-options");

type Row = Record<string, unknown>;
type Mail = { to: string; subject: string; text: string; html: string };
let db: Record<string, Row[]>;
let used: Row[];
let mails: Mail[];
let ok: boolean;

/** Supabase giả trong bộ nhớ: đủ các phép lọc mà mail-options dùng. */
function query(table: string) {
  let rows = (db[table] ??= []);
  let op = "select";
  let result: Row[] | null = null;
  const f = (p: (r: Row) => boolean) => ((rows = rows.filter(p)), q);
  const q: Record<string, unknown> & PromiseLike<unknown> = {
    select: () => q,
    delete: () => ((op = "delete"), q),
    upsert: (add: Row[]) => {
      const id = (r: Row) => `${r.workspace_id}|${r.kind}|${r.key}`;
      result = add.filter((r) => !db[table]!.some((x) => id(x) === id(r)));
      db[table]!.push(...result.map((r) => ({ created_at: NOW.toISOString(), ...r })));
      return q;
    },
    eq: (c: string, v: unknown) => f((r) => r[c] === v),
    in: (c: string, v: unknown[]) => f((r) => v.includes(r[c])),
    gte: (c: string, v: string) => f((r) => r[c] != null && String(r[c]) >= v),
    lt: (c: string, v: string) => f((r) => r[c] != null && String(r[c]) < v),
    not: (c: string) => f((r) => r[c] != null),
    or: () => q,
    order: (c: string, o?: { ascending: boolean }) => ((rows = [...rows].sort((a, b) => (String(a[c]) < String(b[c]) ? -1 : 1) * (o?.ascending === false ? -1 : 1))), q),
    limit: (n: number) => ((rows = rows.slice(0, n)), q),
    maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
    then: (done) => {
      if (op === "delete") db[table] = db[table]!.filter((r) => !rows.includes(r));
      const data = result ?? rows;
      return Promise.resolve({ data, count: data.length, error: null }).then(done as never);
    },
  };
  return q;
}
const admin = { from: query, rpc: async () => ({ data: used, error: null }), auth: { admin: { getUserById: async (id: string) => ({ data: { user: { email: `${id}@example.com` } } }) } } } as never;

// Thứ hai 21/12/2026, 08:05 giờ VN.
const NOW = new Date("2026-12-21T01:05:00Z");
const run = (now = NOW) => runMailOptions({ admin, origin: "https://x.vn", now, planOf: async () => "free", sendMail: async (m) => (ok && mails.push(m as Mail), { ok }) });
const at = (h: number) => new Date(NOW.getTime() + h * 3_600_000).toISOString();
const post = (id: string, r: Row): Row => ({ id, workspace_id: "w", platform: "youtube", title: `Bài ${id}`, published_at: null, scheduled_at: null, remote_url: null, notice: null, stats: null, ...r });
const prefs = (mail: Row) => (db.media_settings = [{ workspace_id: "w", settings: { mail } }]);
const subjects = () => mails.map((m) => m.subject);

beforeEach(() => {
  db = { workspaces: [{ id: "w", owner_id: "chu" }] };
  used = [];
  mails = [];
  ok = true;
});

describe("email tự chọn", () => {
  it("mặc định: chỉ báo sự cố (bài kẹt, mất kết nối), không báo đăng xong; chạy lại không gửi trùng", async () => {
    db.social_posts = [post("a", { status: "publishing", scheduled_at: at(-2) }), post("b", { status: "published", published_at: at(-0.1) }), post("c", { status: "scheduled", scheduled_at: at(-0.5) })];
    db.oauth_connections = [{ id: "k", workspace_id: "w", provider: "facebook_pages", account_name: "Page A", status: "revoked", updated_at: at(-1) }];
    expect(await run()).toEqual({ sent: 2, failed: 0 });
    expect(subjects()).toEqual([expect.stringContaining("1 bài quá giờ"), expect.stringContaining("mất kết nối")]);
    expect(mails[0]!.to).toBe("chu@example.com");
    expect(mails[0]!.text).toContain("Bài a");
    expect(mails[0]!.text).not.toContain("Bài c");
    expect(await run()).toEqual({ sent: 0, failed: 0 });
  });
  it("đăng thành công gộp một thư kèm link; chỉ bật lưu ý thì chỉ bài có lưu ý", async () => {
    db.social_posts = [post("a", { status: "published", published_at: at(-0.2), remote_url: "https://yt/1" }), post("b", { status: "published", published_at: at(-0.1), notice: "Video để riêng tư" })];
    prefs({ notice: true });
    await run();
    expect(mails).toHaveLength(1);
    expect(mails[0]!.text).not.toContain("Bài a");
    expect(mails[0]!.text).toContain("Video để riêng tư");
    db.media_mail_log = [];
    prefs({ published: true });
    await run();
    expect(mails).toHaveLength(2);
    expect(mails[1]!.text).toContain("https://yt/1");
    expect(mails[1]!.subject).toContain("2 posts published");
  });
  it("gửi hỏng thì lượt sau gửi lại", async () => {
    db.social_posts = [post("a", { status: "scheduled", scheduled_at: at(-2) })];
    ok = false;
    expect(await run()).toEqual({ sent: 0, failed: 1 });
    ok = true;
    expect(await run()).toEqual({ sent: 1, failed: 0 });
  });
  it("lịch hôm nay: đúng giờ chọn, chỉ bài còn lại trong ngày VN, ngày trống không gửi", async () => {
    prefs({ daily: true, hour: 8 });
    db.social_posts = [post("a", { status: "scheduled", scheduled_at: at(5) }), post("mai", { status: "scheduled", scheduled_at: at(17) })];
    await run(new Date("2026-12-21T00:59:00Z"));
    expect(mails).toHaveLength(0);
    await run();
    await run();
    expect(mails).toHaveLength(1);
    expect(mails[0]!.text).toContain("Bài a");
    expect(mails[0]!.text).not.toContain("Bài mai");
    db.social_posts = [];
    await run(new Date("2026-12-22T01:05:00Z"));
    expect(mails).toHaveLength(1);
  });
  it("tổng kết tuần: đúng thứ; chưa có số liệu thì không ghi 0 lượt xem", async () => {
    prefs({ weekly: true, weekday: 1 });
    db.social_posts = [post("a", { status: "published", published_at: at(-30), stats: { views: 1200 } }), post("b", { status: "published", published_at: at(-40) }), post("c", { status: "scheduled", scheduled_at: at(30) })];
    await run(new Date("2026-12-22T01:05:00Z"));
    expect(mails).toHaveLength(0);
    await run();
    expect(mails[0]!.text).toContain("2 bài đã đăng, 0 bài lỗi, 1.200 lượt xem đã ghi nhận. 7 ngày tới: 1 bài đã hẹn.");
    db.media_mail_log = [];
    db.social_posts = [post("b", { status: "published", published_at: at(-40) })];
    await run();
    expect(mails[1]!.text).not.toContain("lượt xem");
  });
  it("lịch trống: mỗi đợt nhắc một lần, hẹn thêm rồi trống lại thì nhắc tiếp", async () => {
    prefs({ gap: true, gapDays: 3 });
    db.social_posts = [post("a", { status: "scheduled", scheduled_at: at(24) })];
    await run();
    expect(mails).toHaveLength(0);
    db.social_posts = [post("a", { status: "published", scheduled_at: at(-24) })];
    await run();
    await run(new Date("2026-12-22T01:05:00Z"));
    expect(subjects()).toEqual([expect.stringContaining("Lịch đăng đang trống")]);
    db.social_posts = [post("a", { status: "published", scheduled_at: at(-12) })];
    await run();
    expect(mails).toHaveLength(2);
  });
  it("dung lượng: báo ở 80% và 95%, mỗi mức một lần mỗi tháng, tắt thì thôi", async () => {
    const mb = 1024 * 1024;
    used = [{ workspace_id: "w", used: 250 * mb }];
    await run();
    await run();
    expect(subjects()).toEqual([expect.stringContaining("83%")]);
    used = [{ workspace_id: "w", used: 299 * mb }];
    await run();
    expect(mails).toHaveLength(2);
    db.media_mail_log = [];
    prefs({ storage: false });
    await run();
    expect(mails).toHaveLength(2);
  });
});
