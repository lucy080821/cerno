"use client";

import { useEffect, useState } from "react";
import { VISIBLE_PLATFORMS, PLATFORM_LABEL, PLATFORM_PROVIDER, type AccountItem, type Platform } from "@/lib/publish/types";
import { useDialog } from "@/components/ui/DialogProvider";
import { vnDateTime } from "@/lib/format/vn-time";
import { Spinner } from "@/components/Spinner";
import { ApiError, api } from "./api";
import type { PublishData } from "./PublishView";
import s from "./publish.module.css";
import { PlatformIcon } from "./PlatformIcon";

const HINT: Record<Platform, string> = {
  facebook: "Chỉ đăng được lên Fanpage (không đăng lên trang cá nhân). Tối đa 30 Reels mỗi 24 giờ cho mỗi Page.",
  youtube: "Video dọc ngắn sẽ được YouTube xếp vào Shorts. Khi app Cerno chưa được Google xác minh, video tải lên ở chế độ riêng tư.",
  tiktok: "Khi app Cerno chưa được TikTok duyệt, chỉ đăng được khi tài khoản TikTok để riêng tư và bài ở chế độ Chỉ mình tôi.",
  linkedin: "Đăng video và ảnh lên trang LinkedIn cá nhân (chưa hỗ trợ trang công ty). LinkedIn chỉ cấp quyền 60 ngày: hết hạn thì bấm kết nối lại.",
};

/** Số ngày còn lại tới mốc phải kết nối lại (làm tròn lên). */
const daysLeft = (iso: string) => Math.ceil((Date.parse(iso) - Date.now()) / 86400_000);

/** Kết nối Fanpage / kênh YouTube / tài khoản TikTok để đăng bài, và bước chọn Page sau khi đăng nhập Facebook. */
export function Accounts({ data, pick, onPicked }: { data: PublishData; pick: string | null; onPicked: () => void }) {
  const dialog = useDialog();
  const [busy, setBusy] = useState<string | null>(null);

  async function disconnect(a: AccountItem) {
    const ok = await dialog.confirm({
      title: "Ngắt kết nối tài khoản?",
      message: `Cerno sẽ không đăng được lên "${a.accountName ?? a.accountId}" nữa. Bài đã hẹn giờ trên tài khoản này sẽ báo lỗi. Bài đã đăng không bị ảnh hưởng.`,
      confirmText: "Ngắt kết nối",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(a.id);
    try {
      await api.disconnect(a.id);
      await data.reload();
    } catch (e) {
      await dialog.alert({ title: "Không ngắt được", message: e instanceof ApiError ? e.message : "Thử lại sau." });
    } finally {
      setBusy(null);
    }
  }

  const start = (p: Platform) => `/api/oauth/${PLATFORM_PROVIDER[p]}/start?return=/publish`;

  return (
    <div className={s.form}>
      {pick && <PagePicker id={pick} onDone={async () => { onPicked(); await data.reload(); }} />}
      <div className={s.accounts}>
        {VISIBLE_PLATFORMS.map((p) => {
          const list = data.accounts.filter((a) => a.platform === p);
          const ready = data.configured[p];
          return (
            <div key={p} className={s.acc}>
              <strong className={s.platformCell}><PlatformIcon platform={p} size={18} />{PLATFORM_LABEL[p]}</strong>
              <span className={`${s.small} ${s.muted}`}>{HINT[p]}</span>
              {list.length > 0 && (
                <ul className={s.accList}>
                  {list.map((a) => (
                    <li key={a.id} className={s.row}>
                      <span data-i18n-skip>{a.accountName ?? a.accountId}</span>
                      {a.status === "revoked" && <span className={s.dot} data-s="failed">Cần kết nối lại</span>}
                      {a.status === "active" && a.reconnectBy && <ReconnectBy iso={a.reconnectBy} />}
                      <span className={s.spacer} />
                      <button className={`${s.link} ${s.danger}`} disabled={busy === a.id} onClick={() => disconnect(a)}>Ngắt</button>
                    </li>
                  ))}
                </ul>
              )}
              {ready ? (
                <a className={`${s.btn} ${list.length ? "" : s.primary}`} href={start(p)}>
                  {list.length ? (p === "facebook" ? "Kết nối thêm Page" : p === "linkedin" ? "Kết nối lại hoặc thêm tài khoản" : "Kết nối thêm tài khoản") : `Kết nối ${PLATFORM_LABEL[p]}`}
                </a>
              ) : (
                <button className={s.btn} disabled title="Chưa cấu hình trên máy chủ">Chưa bật trên máy chủ</button>
              )}
            </div>
          );
        })}
      </div>
      {data.accounts.some((a) => a.platform === "tiktok" || a.platform === "youtube") && (
        <div className={`${s.notice} ${s.info}`}>Trong thời gian Cerno chờ TikTok và Google duyệt, bài đăng có thể ở chế độ riêng tư. Bạn tự đổi sang công khai trong app TikTok hoặc YouTube Studio.</div>
      )}
    </div>
  );
}

/** Hạn quyền của nền tảng không tự làm mới (LinkedIn): còn ≤ 10 ngày thì nhắc, đã hết thì báo cần kết nối lại. */
function ReconnectBy({ iso }: { iso: string }) {
  const d = daysLeft(iso);
  if (!Number.isFinite(d)) return null;
  if (d <= 0) return <span className={s.dot} data-s="failed">Cần kết nối lại</span>;
  return (
    <span className={s.dot} data-s={d <= 10 ? "failed" : "draft"} title={vnDateTime(iso)}>
      {d <= 10 ? `Hết hạn sau ${d} ngày, hãy kết nối lại` : `Hạn quyền còn ${d} ngày`}
    </span>
  );
}

function PagePicker({ id, onDone }: { id: string; onDone: () => Promise<void> }) {
  const [pages, setPages] = useState<{ id: string; name: string }[] | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .pending(id)
      .then((r) => {
        setPages(r.accounts);
        setChosen(new Set(r.accounts.length === 1 ? [r.accounts[0]!.id] : []));
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : "Không tải được danh sách Page."));
  }, [id]);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api.pickPending(id, [...chosen]);
      await onDone();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Không lưu được.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={s.panel}>
      <div className={s.panelTitle}>Chọn Fanpage muốn kết nối</div>
      {error && <div className={`${s.notice} ${s.err}`}>{error}</div>}
      {!pages && !error && <Spinner />}
      {pages && (
        <div className={s.form}>
          {pages.length === 0 && <p className={s.muted}>Tài khoản Facebook này không quản lý Page nào có quyền đăng bài.</p>}
          {pages.map((p) => (
            <label key={p.id} className={s.check}>
              <input
                type="checkbox"
                checked={chosen.has(p.id)}
                onChange={(e) => setChosen((c) => {
                  const n = new Set(c);
                  if (e.target.checked) n.add(p.id);
                  else n.delete(p.id);
                  return n;
                })}
              />
              <span data-i18n-skip>{p.name}</span>
            </label>
          ))}
          <div className={s.row}>
            <button className={`${s.btn} ${s.primary}`} disabled={busy || chosen.size === 0} onClick={save}>{busy ? "Đang lưu…" : `Kết nối ${chosen.size} Page`}</button>
            <button className={s.btn} disabled={busy} onClick={() => void onDone()}>Bỏ qua</button>
          </div>
        </div>
      )}
    </div>
  );
}
