import { adminFor } from "@/lib/server/admin/guard";
import { loadWorkspaces } from "@/lib/server/admin/data";
import { PLAN_LIMITS } from "@/lib/limits";
import { can } from "@/lib/admin/roles";
import { Denied, PageHead } from "@/components/admin/ui";
import { PlanControl } from "@/components/admin/PlanControl";
import { fmtBytes, fmtDateTime } from "@/lib/admin/format";
import s from "@/components/admin/admin.module.css";

export const dynamic = "force-dynamic";

export default async function WorkspacesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await adminFor("workspaces.view");
  if (!admin) return <Denied />;
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw)?.trim().slice(0, 80) ?? "";
  const rows = await loadWorkspaces(q);
  const canEdit = can(admin, "plan.edit");
  return (
    <>
      <PageHead title="Workspace" sub={q ? `Kết quả cho “${q}” (${rows.length})` : "100 workspace mới nhất. Dùng ô tìm kiếm bên trái để lọc theo tên hoặc email chủ."} />
      <div className={s.tableWrap}>
        <table className={s.table}>
          <thead>
            <tr><th>Workspace</th><th>Chủ</th><th>Gói</th><th>Hết hạn</th><th className={s.num}>Kênh</th><th className={s.num}>Video</th><th className={s.num}>Dung lượng</th><th className={s.num}>Phút nghe tháng này</th><th className={s.num}>Bài (đã đăng)</th><th>Bài gần nhất</th><th>Đổi gói</th></tr>
          </thead>
          <tbody>
            {rows.length ? rows.map((w) => (
              <tr key={w.id}>
                <td><b>{w.name}</b><div className={s.muted}>{fmtDateTime(w.created_at)}</div></td>
                <td>{w.owner_email ?? "—"}</td>
                <td><span className={`${s.pill} ${w.plan === "paid" ? s.pillOk : ""}`}>{w.plan === "paid" ? "Trả phí" : "Miễn phí"}</span></td>
                <td className={s.muted}>{w.plan === "paid" ? (w.plan_until ? fmtDateTime(w.plan_until) : "Không hết hạn") : "—"}</td>
                <td className={s.num}>{w.channels}</td>
                <td className={s.num}>{w.videos}</td>
                <td className={s.num}>{fmtBytes(w.storage_bytes)}<div className={s.muted}>/ {fmtBytes(PLAN_LIMITS[w.plan === "paid" ? "paid" : "free"].storageBytes)}</div></td>
                <td className={s.num}>{w.stt_minutes ?? 0}<div className={s.muted}>/ {PLAN_LIMITS[w.plan === "paid" ? "paid" : "free"].sttMinutes}</div></td>
                <td className={s.num}>{w.posts} ({w.published})</td>
                <td className={s.muted}>{fmtDateTime(w.last_post_at)}</td>
                <td><PlanControl id={w.id} name={w.name} plan={w.plan} canEdit={canEdit} /></td>
              </tr>
            )) : <tr><td colSpan={11} className={s.empty}>Không có workspace</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
