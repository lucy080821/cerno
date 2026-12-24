"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PLATFORM_LABEL, STATUS_LABEL, isPlatformScheduled, isoToVnLocal, postStatusLabel, type Platform, type PostItem, type PostStatus } from "@/lib/publish/types";
import { useDialog } from "@/components/ui/DialogProvider";
import { Spinner } from "@/components/Spinner";
import { ApiError, api } from "./api";
import s from "./publish.module.css";
import c from "./calendar.module.css";
import { PlatformIcon } from "./PlatformIcon";
import { Pager } from "./Pager";

/** Số VIDEO mỗi trang của bảng Trạng thái và số liệu (mỗi video gồm các bài trên từng nền tảng). */
const PAGE_SIZE = 10;

/** Gom bài theo video, giữ thứ tự lần xuất hiện đầu tiên (bài mới nhất của video quyết định vị trí). */
function groupByVideo(posts: PostItem[]): PostItem[][] {
  const map = new Map<string, PostItem[]>();
  for (const p of posts) {
    const g = map.get(p.videoId);
    if (g) g.push(p);
    else map.set(p.videoId, [p]);
  }
  return [...map.values()];
}

const fmt = (n: number | undefined) => (n === undefined ? "—" : n.toLocaleString("vi-VN"));
const when = (iso: string | null) => (iso ? isoToVnLocal(iso).replace("T", " ") : "—");

/** Bảng mọi bài đăng: trạng thái, link, số liệu từng nền tảng (cập nhật mỗi ~1 giờ hoặc bấm "Cập nhật ngay"), lỗi + nút Thử lại / Huỷ. */
export function PostsTable({ version, onOpen, onChanged }: { version: number; onOpen: (videoId: string) => void; onChanged: () => Promise<void> }) {
  const dialog = useDialog();
  const [posts, setPosts] = useState<PostItem[] | null>(null);
  const [platform, setPlatform] = useState<Platform | "">("");
  const [status, setStatus] = useState<PostStatus | "">("");
  const [busy, setBusy] = useState<string | null>(null);
  const [page, setPage] = useState(0);

  const load = useCallback(async () => {
    try {
      setPosts((await api.posts()).posts);
    } catch {
      setPosts([]);
    }
  }, []);
  useEffect(() => void load(), [load, version]);

  const shown = useMemo(
    () => (posts ?? []).filter((p) => (!platform || p.platform === platform) && (!status || p.status === status)),
    [posts, platform, status],
  );
  const groups = useMemo(() => groupByVideo(shown), [shown]);
  const pages = Math.max(1, Math.ceil(groups.length / PAGE_SIZE));
  const at = Math.min(page, pages - 1);
  const pageGroups = groups.slice(at * PAGE_SIZE, at * PAGE_SIZE + PAGE_SIZE);
  useEffect(() => setPage(0), [platform, status]);
  // Tổng tính trên mọi bài khớp bộ lọc (không chỉ trang đang xem).
  const totals = useMemo(() => {
    const t = { views: 0, likes: 0, comments: 0 };
    for (const p of shown) {
      t.views += p.stats?.views ?? 0;
      t.likes += p.stats?.likes ?? 0;
      t.comments += p.stats?.comments ?? 0;
    }
    return t;
  }, [shown]);

  async function refresh() {
    setBusy("stats");
    try {
      await api.refreshStats();
      await load();
    } catch (e) {
      await dialog.alert({ title: "Không cập nhật được số liệu", message: e instanceof ApiError ? e.message : "Thử lại sau." });
    } finally {
      setBusy(null);
    }
  }

  async function act(p: PostItem, kind: "retry" | "cancel") {
    if (kind === "cancel") {
      const ok = await dialog.confirm({
        title: "Huỷ bài này?",
        message: isPlatformScheduled(p)
          ? `Video đã hẹn giờ trên ${PLATFORM_LABEL[p.platform]} sẽ bị xoá và không được đăng nữa.`
          : `Bài trên ${PLATFORM_LABEL[p.platform]} sẽ không được đăng nữa.`,
        confirmText: "Huỷ bài",
        tone: "danger",
      });
      if (!ok) return;
    }
    setBusy(p.id);
    try {
      const r = await (kind === "retry" ? api.retry(p.id) : api.cancel(p.id));
      await load();
      await onChanged();
      const warning = (r as { warning?: string | null } | null)?.warning;
      if (warning) await dialog.alert({ title: "Đã huỷ trong Cerno", message: warning });
    } catch (e) {
      await dialog.alert({ title: kind === "retry" ? "Không thử lại được" : "Không huỷ được", message: e instanceof ApiError ? e.message : "Thử lại sau." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={s.panel}>
      <div className={s.filters} style={{ marginBottom: 10 }}>
        <div className={c.tabs} role="group" aria-label="Nền tảng">
          <button className={c.tab} aria-pressed={platform === ""} onClick={() => setPlatform("")}>Tất cả</button>
          {(Object.keys(PLATFORM_LABEL) as Platform[]).map((p) => (
            <button key={p} className={c.tab} aria-pressed={platform === p} onClick={() => setPlatform(p)}>
              <PlatformIcon platform={p} size={14} className={c.picon} />
              {PLATFORM_LABEL[p]}
            </button>
          ))}
        </div>
        <select className={s.select} value={status} onChange={(e) => setStatus(e.target.value as PostStatus | "")} aria-label="Trạng thái">
          <option value="">Mọi trạng thái</option>
          {(Object.keys(STATUS_LABEL) as PostStatus[]).map((k) => (
            <option key={k} value={k}>{STATUS_LABEL[k]}</option>
          ))}
        </select>
        <span className={s.spacer} />
        <span className={s.muted}>
          Tổng: {fmt(totals.views)} lượt xem · {fmt(totals.likes)} lượt thích · {fmt(totals.comments)} bình luận
        </span>
        <button className={s.link} disabled={busy === "stats"} onClick={() => void refresh()}>{busy === "stats" ? "Đang cập nhật…" : "Cập nhật ngay"}</button>
      </div>
      {posts === null ? (
        <Spinner />
      ) : shown.length === 0 ? (
        <p className={s.muted}>Chưa có bài đăng nào.</p>
      ) : (
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr>
                <th>Video</th>
                <th>Nền tảng</th>
                <th>Trạng thái</th>
                <th>Giờ</th>
                <th className={s.num}>Lượt xem</th>
                <th className={s.num}>Thích</th>
                <th className={s.num}>Bình luận</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {pageGroups.map((g) =>
                g.map((p, i) => (
                  <tr key={p.id} className={i === 0 ? s.groupStart : s.groupRest}>
                    {i === 0 && (
                      <td rowSpan={g.length} className={s.videoCell}>
                        <button className={s.link} onClick={() => onOpen(p.videoId)} data-i18n-skip>{p.videoTitle || "(chưa đặt tên)"}</button>
                        {p.accountName && <div className={`${s.small} ${s.muted}`} data-i18n-skip>{p.accountName}</div>}
                      </td>
                    )}
                    <td>
                      <span className={s.platformCell}>
                        <PlatformIcon platform={p.platform} size={16} />
                        {PLATFORM_LABEL[p.platform]}
                      </span>
                    </td>
                    <td>
                      <span className={s.dot} data-s={p.status}>{postStatusLabel(p)}</span>
                      {p.status === "failed" && p.lastError && <div className={`${s.small} ${s.danger}`} data-i18n-skip>{p.lastError}</div>}
                      {p.notice && <div className={`${s.small} ${s.muted}`}>{p.notice}</div>}
                    </td>
                    <td>{when(p.status === "published" ? p.publishedAt : p.scheduledAt)}</td>
                    <td className={s.num}>{fmt(p.stats?.views)}</td>
                    <td className={s.num}>{fmt(p.stats?.likes)}</td>
                    <td className={s.num}>{fmt(p.stats?.comments)}</td>
                    <td>
                      <div className={s.row}>
                        {p.remoteUrl && <a className={s.link} href={p.remoteUrl} target="_blank" rel="noreferrer">Mở bài</a>}
                        {p.status === "failed" && <button className={s.link} disabled={busy === p.id} onClick={() => act(p, "retry")}>{busy === p.id ? "Đang thử…" : "Thử lại"}</button>}
                        {["draft", "scheduled", "failed"].includes(p.status) && <button className={`${s.link} ${s.danger}`} disabled={busy === p.id} onClick={() => act(p, "cancel")}>Huỷ</button>}
                      </div>
                    </td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
      )}
      <Pager at={at} pages={pages} onPage={setPage} />
      {pages > 1 && (
        <p className={`${s.small} ${s.muted}`} style={{ textAlign: "center", margin: "2px 0 0" }}>
          {`Video ${at * PAGE_SIZE + 1}–${Math.min(groups.length, (at + 1) * PAGE_SIZE)} trên ${groups.length}`}
        </p>
      )}
      <p className={`${s.small} ${s.muted}`} style={{ marginTop: 8 }}>Số liệu tự cập nhật khoảng mỗi giờ trong 30 ngày đầu sau khi đăng.</p>
    </div>
  );
}
