import Link from "next/link";
import { adminFor } from "@/lib/server/admin/guard";
import { feedbackImageUrls } from "@/lib/server/feedback-images";
import { createAdminClient } from "@/lib/supabase/admin";
import { FEEDBACK_KINDS, FEEDBACK_LABEL, FEEDBACK_STATUSES, FEEDBACK_STATUS_LABEL, type FeedbackKind, type FeedbackRow, type FeedbackStatus } from "@/lib/feedback/feedback";
import { Denied, PageHead, Tabs } from "@/components/admin/ui";
import { FeedbackList } from "@/components/admin/FeedbackList";
import s from "@/components/admin/admin.module.css";

export const dynamic = "force-dynamic";

const PAGE = 30;

export default async function FeedbackPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!(await adminFor("feedback.view"))) return <Denied />;
  const p = await searchParams;
  const status = FEEDBACK_STATUSES.find((x) => x === p.status) ?? null;
  const kind = FEEDBACK_KINDS.find((x) => x === p.kind) ?? null;
  const page = Math.min(1000, Math.max(1, Math.floor(Number(p.page)) || 1));

  const db = createAdminClient();
  const count = async (st: FeedbackStatus | null) => {
    let q = db.from("feedback").select("id", { count: "exact", head: true });
    if (st) q = q.eq("status", st);
    if (kind) q = q.eq("kind", kind);
    return (await q).count ?? 0;
  };
  let list = db.from("feedback").select("id, created_at, kind, rating, message, name, email, page, status, images").order("created_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  if (status) list = list.eq("status", status);
  if (kind) list = list.eq("kind", kind);
  const [{ data, error }, total, ...byStatus] = await Promise.all([list, count(null), ...FEEDBACK_STATUSES.map(count)]);
  if (error) console.warn("[admin] feedback:", error.message);

  const rows = (data ?? []) as (Omit<FeedbackRow, "images"> & { images: string[] })[];
  const urls = await feedbackImageUrls(db, rows.flatMap((r) => r.images));
  const shown = status ? byStatus[FEEDBACK_STATUSES.indexOf(status)]! : total;
  const query = new URLSearchParams({ ...(status && { status }), ...(kind && { kind }) }).toString();
  const href = (st: FeedbackStatus | null, k: FeedbackKind | null, pg = 1) => {
    const q = new URLSearchParams({ ...(st && { status: st }), ...(k && { kind: k }), ...(pg > 1 && { page: String(pg) }) }).toString();
    return `/admin/feedback${q ? `?${q}` : ""}`;
  };

  return (
    <>
      <PageHead title="Góp ý của khách" sub="Mọi góp ý gửi từ nút Góp ý trong app, mới nhất ở trên." />
      <Tabs current={href(status, kind)} items={[{ href: href(null, kind), label: `Tất cả (${total})` }, ...FEEDBACK_STATUSES.map((st, i) => ({ href: href(st, kind), label: `${FEEDBACK_STATUS_LABEL[st]} (${byStatus[i]})` }))]} />
      <div className={s.range} style={{ flexWrap: "wrap" }}>
        <Link href={href(status, null)} className={`${s.chip} ${kind ? "" : s.chipOn}`}>Mọi loại</Link>
        {FEEDBACK_KINDS.map((k) => <Link key={k} href={href(status, k)} className={`${s.chip} ${kind === k ? s.chipOn : ""}`}>{FEEDBACK_LABEL[k]}</Link>)}
        {shown ? <a className={`${s.btn} ${s.btnLine} ${s.btnSm} ${s.btnLink}`} style={{ marginLeft: "auto" }} href={`/api/admin/feedback/export${query ? `?${query}` : ""}`} download>Xuất Excel</a> : null}
      </div>
      {error ? (
        <p className={`${s.msg} ${s.msgBad}`}>Chưa tải được góp ý. Kiểm tra migration 0058_feedback_admin.sql đã chạy chưa.</p>
      ) : rows.length ? (
        <FeedbackList rows={rows.map((r) => ({ ...r, images: r.images.flatMap((x) => urls.get(x) ?? []), lostImages: r.images.filter((x) => !urls.has(x)).length }))} />
      ) : (
        <div className={`${s.card} ${s.empty}`}>Chưa có góp ý nào</div>
      )}
      {page > 1 || shown > page * PAGE ? (
        <div className={s.btnRow}>
          {page > 1 ? <Link className={s.chip} href={href(status, kind, page - 1)}>Trang trước</Link> : null}
          {shown > page * PAGE ? <Link className={s.chip} href={href(status, kind, page + 1)}>Trang sau</Link> : null}
        </div>
      ) : null}
    </>
  );
}
