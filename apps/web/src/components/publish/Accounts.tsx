"use client";

import { useEffect, useState } from "react";
import { BETA_LOCKED, BETA_LOCK_NOTE, VISIBLE_PLATFORMS, PLATFORM_LABEL, PLATFORM_PROVIDER, type AccountItem, type ChannelItem, type Platform } from "@/lib/publish/types";
import { showPlanLimit } from "@/lib/upgrade";
import { useDialog } from "@/components/ui/DialogProvider";
import { vnDateTime } from "@/lib/format/vn-time";
import { Spinner } from "@/components/Spinner";
import { ApiError, api } from "./api";
import type { PublishData } from "./PublishView";
import s from "./publish.module.css";
import a from "./accounts.module.css";
import { PlatformIcon } from "./PlatformIcon";
import { useUsageStore } from "./library-store";
import Link from "next/link";

/** Nền tảng nhận những dạng nội dung nào (video ngắn/dài do Cerno tự nhận diện lúc đăng). */
const FORMATS: Record<Platform, string> = {
  facebook: "Reels · Video dài · Ảnh",
  youtube: "Shorts · Video dài",
  tiktok: "Video · Ảnh",
  instagram: "Reels · Ảnh",
  linkedin: "Video · Ảnh",
};

const HINT: Record<Platform, string> = {
  facebook: "Đăng lên Fanpage (không đăng lên trang cá nhân). Video dọc ngắn thành Reels (tối đa 30 Reels mỗi 24 giờ cho mỗi Page), video dài hoặc khung ngang thành video thường của Page.",
  youtube: "Video dọc tối đa 3 phút được YouTube xếp vào Shorts, video dài hoặc khung ngang thành video thường. Khi app Cerno chưa được Google xác minh, video tải lên ở chế độ riêng tư.",
  tiktok: "Khi app Cerno chưa được TikTok duyệt, chỉ đăng được khi tài khoản TikTok để riêng tư và bài ở chế độ Chỉ mình tôi.",
  instagram: "Đăng Reels (video 3 giây tới 15 phút) và ảnh lên tài khoản Instagram chuyên nghiệp (Doanh nghiệp hoặc Nhà sáng tạo) đã liên kết với một Fanpage Facebook.",
  linkedin: "Đăng video và ảnh lên trang LinkedIn cá nhân (chưa hỗ trợ trang công ty). LinkedIn chỉ cấp quyền 60 ngày: hết hạn thì bấm kết nối lại.",
};

/** Câu chữ theo loại tài khoản của nền tảng (Fanpage, kênh, tài khoản), viết trọn câu để dịch được. */
const unitOf = (p: Platform) => (p === "facebook" ? "page" : p === "youtube" ? "channel" : "account");
const COUNT = { page: (n: number) => `${n} Fanpage`, channel: (n: number) => `${n} kênh`, account: (n: number) => `${n} tài khoản` };
const CONNECTED = { page: (n: number) => `Đã kết nối ${n} Fanpage`, channel: (n: number) => `Đã kết nối ${n} kênh`, account: (n: number) => `Đã kết nối ${n} tài khoản` };
const EMPTY = { page: "Chưa kết nối Fanpage nào.", channel: "Chưa kết nối kênh nào.", account: "Chưa kết nối tài khoản nào." };
const ADD_TITLE = { page: "Thêm Fanpage", channel: "Thêm kênh", account: "Thêm tài khoản" };

/** Số ngày còn lại tới mốc phải kết nối lại (làm tròn lên). */
const daysLeft = (iso: string) => Math.ceil((Date.parse(iso) - Date.now()) / 86400_000);
const startUrl = (p: Platform, channelId?: string | null) => `/api/oauth/${PLATFORM_PROVIDER[p]}/start?return=/publish${channelId ? `&channel=${encodeURIComponent(channelId)}` : ""}`;
const initial = (name: string) => (name.replace(/^@/, "").trim()[0] ?? "?").toUpperCase();

/**
 * Tab Tài khoản: mỗi nền tảng một thẻ lớn (2 thẻ mỗi hàng) liệt kê tài khoản đã kết nối; nút "Thêm kết nối" ở đầu trang mở hộp chọn
 * nền tảng; mỗi thẻ cũng có nút thêm riêng. Sau khi đăng nhập Facebook thì có bước chọn Page.
 */
export function Accounts({ data, pick, onPicked }: { data: PublishData; pick: string | null; onPicked: () => void }) {
  const dialog = useDialog();
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  async function disconnect(acc: AccountItem) {
    const ok = await dialog.confirm({
      title: "Ngắt kết nối tài khoản?",
      message: `Cerno sẽ không đăng được lên "${acc.accountName ?? acc.accountId}" nữa. Bài đã hẹn giờ trên tài khoản này sẽ báo lỗi. Bài đã đăng vẫn còn trên nền tảng nhưng ngừng cập nhật số liệu. Nếu chỉ cần cấp lại quyền, hãy dùng nút Kết nối lại.`,
      confirmText: "Ngắt kết nối",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(acc.id);
    try {
      await api.disconnect(acc.id);
      await data.reload();
    } catch (e) {
      await dialog.alert({ title: "Không ngắt được", message: e instanceof ApiError ? e.message : "Thử lại sau." });
    } finally {
      setBusy(null);
    }
  }

  const usage = useUsageStore((u) => u.usage);
  const total = data.accounts.length;
  const platformsUsed = new Set(data.accounts.map((x) => x.platform)).size;
  const channels = data.channels;
  const full = !!usage && usage.channels.used >= usage.channels.max;

  async function addChannel() {
    const name = await dialog.prompt({
      title: "Thêm kênh",
      label: "Tên kênh (thương hiệu hoặc người sáng tạo, ví dụ \"Cerno Beauty\")",
      defaultValue: `Kênh ${(channels?.length ?? 0) + 1}`,
      confirmText: "Tạo kênh",
      validate: (v: string) => (v.trim() ? null : "Hãy nhập tên kênh."),
    });
    if (name === null) return;
    setBusy("channel");
    try {
      await api.createChannel(name.trim());
      await data.reload();
    } catch (e) {
      if (e instanceof ApiError && e.body.code === "plan_limit") await showPlanLimit(dialog, e.message);
      else await dialog.alert({ title: "Không tạo được kênh", message: e instanceof ApiError ? e.message : "Thử lại sau." });
    } finally {
      setBusy(null);
    }
  }

  async function renameChannel(c: ChannelItem) {
    const name = await dialog.prompt({ title: "Đổi tên kênh", label: "Tên kênh", defaultValue: c.name, confirmText: "Lưu", validate: (v: string) => (v.trim() ? null : "Hãy nhập tên kênh.") });
    if (name === null || name.trim() === c.name) return;
    try {
      await api.renameChannel(c.id, name.trim());
      await data.reload();
    } catch (e) {
      await dialog.alert({ title: "Không đổi được tên", message: e instanceof ApiError ? e.message : "Thử lại sau." });
    }
  }

  async function removeChannel(c: ChannelItem) {
    const ok = await dialog.confirm({ title: "Xoá kênh?", message: `Kênh "${c.name}" sẽ bị xoá. Bài đã đăng không bị ảnh hưởng.`, confirmText: "Xoá kênh", tone: "danger" });
    if (!ok) return;
    try {
      await api.deleteChannel(c.id);
      await data.reload();
    } catch (e) {
      await dialog.alert({ title: "Không xoá được kênh", message: e instanceof ApiError ? e.message : "Thử lại sau." });
    }
  }

  const unassigned = channels ? data.accounts.filter((x) => !x.channelId || !channels.some((c) => c.id === x.channelId)) : [];

  return (
    <div className={a.wrap}>
      {pick && <PagePicker id={pick} onDone={async () => { onPicked(); await data.reload(); }} />}
      <div className={a.toolbar}>
        <div>
          <h2 className={a.h2}>{channels ? "Kênh của bạn" : "Tài khoản đã kết nối"}</h2>
          <p className={a.sub}>
            {channels
              ? "Mỗi kênh là một thương hiệu hoặc người sáng tạo, gồm các tài khoản Facebook, YouTube, TikTok, Instagram, LinkedIn của họ (mỗi nền tảng một tài khoản). Cerno đăng bài bằng các tài khoản này."
              : total
                ? `${total} tài khoản trên ${platformsUsed} nền tảng. Cerno đăng bài bằng các tài khoản này.`
                : "Chưa kết nối tài khoản nào. Kết nối ít nhất một nền tảng để bắt đầu đăng bài."}
          </p>
        </div>
        {channels ? (
          <button className={a.addBtn} onClick={() => void addChannel()} disabled={busy === "channel"}>
            <span aria-hidden>＋</span> Thêm kênh
          </button>
        ) : (
          <button className={a.addBtn} onClick={() => setAdding(true)}>
            <span aria-hidden>＋</span> Thêm kết nối
          </button>
        )}
      </div>

      {usage && channels && (
        <div className={a.planBar} data-full={full}>
          <span>{`${usage.channels.used} trên ${usage.channels.max} kênh · Gói ${usage.planLabel}`}</span>
          {usage.plan === "free" && <Link href="/upgrade" className={a.planLink}>Nâng cấp để có thêm kênh</Link>}
        </div>
      )}

      {channels ? (
        <div className={a.grid}>
          {channels.length === 0 && <p className={a.sub}>Chưa có kênh nào. Bấm "Thêm kênh" để bắt đầu, rồi kết nối tài khoản các nền tảng vào kênh đó.</p>}
          {channels.map((c) => (
            <ChannelCard key={c.id} channel={c} accounts={data.accounts.filter((x) => x.channelId === c.id)} configured={data.configured} busy={busy} onDisconnect={disconnect} onRename={renameChannel} onDelete={removeChannel} />
          ))}
          {unassigned.length > 0 && (
            <section className={a.card}>
              <header className={a.cardHead}>
                <div className={a.cardTitle}><strong>Chưa thuộc kênh nào</strong></div>
              </header>
              <ul className={a.list}>
                {unassigned.map((x) => (
                  <li key={x.id} className={a.item}>
                    <Avatar id={x.id} name={x.accountName ?? x.accountId} />
                    <div className={a.itemMain}>
                      <span className={a.name} data-i18n-skip>{x.accountName ?? x.accountId}</span>
                      <span className={a.state}>{PLATFORM_LABEL[x.platform]}</span>
                    </div>
                    <button className={a.ghostDanger} disabled={busy === x.id} onClick={() => void disconnect(x)}>Ngắt kết nối</button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      ) : (
        <div className={a.grid}>
          {VISIBLE_PLATFORMS.map((p) => (
            <PlatformCard key={p} platform={p} accounts={data.accounts.filter((x) => x.platform === p)} ready={data.configured[p]} busy={busy} onDisconnect={disconnect} />
          ))}
        </div>
      )}

      {channels && <InstagramSteps />}

      {data.accounts.some((x) => x.platform === "tiktok" || x.platform === "youtube") && (
        <div className={`${s.notice} ${s.info}`}>Trong thời gian Cerno chờ TikTok và Google duyệt, bài đăng có thể ở chế độ riêng tư. Bạn tự đổi sang công khai trong app TikTok hoặc YouTube Studio.</div>
      )}
      {adding && <AddConnection data={data} onClose={() => setAdding(false)} />}
    </div>
  );
}

function ChannelCard({ channel, accounts, configured, busy, onDisconnect, onRename, onDelete }: {
  channel: ChannelItem; accounts: AccountItem[]; configured: Record<Platform, boolean>; busy: string | null;
  onDisconnect: (x: AccountItem) => void; onRename: (c: ChannelItem) => void; onDelete: (c: ChannelItem) => void;
}) {
  return (
    <section className={a.card}>
      <header className={a.cardHead}>
        <div className={a.cardTitle}>
          <strong data-i18n-skip>{channel.name}</strong>
          <span className={a.formats}>{`${accounts.length} trên ${VISIBLE_PLATFORMS.length} nền tảng`}</span>
        </div>
        <button className={a.ghost} onClick={() => onRename(channel)} title="Đổi tên kênh">Đổi tên</button>
        {accounts.length === 0 && <button className={a.ghostDanger} onClick={() => onDelete(channel)}>Xoá kênh</button>}
      </header>
      <ul className={a.list}>
        {VISIBLE_PLATFORMS.map((p) => {
          const x = BETA_LOCKED.includes(p) ? undefined : accounts.find((acc) => acc.platform === p);
          return (
            <li key={p} className={a.item}>
              <span className={a.logo}><PlatformIcon platform={p} size={22} /></span>
              {x ? (
                <>
                  <div className={a.itemMain}>
                    <span className={a.name} data-i18n-skip>{x.accountName ?? x.accountId}</span>
                    <span className={a.state}>
                      {x.status === "revoked" ? <span className={s.dot} data-s="failed">Cần kết nối lại</span> : x.reconnectBy ? <ReconnectBy iso={x.reconnectBy} /> : <span className={s.dot} data-s="published">Đang hoạt động</span>}
                    </span>
                    {x.status === "revoked" && x.lastError && <span className={a.err} data-i18n-skip>{x.lastError}</span>}
                  </div>
                  {configured[p] && <a className={a.ghost} href={startUrl(p, channel.id)}>Kết nối lại</a>}
                  <button className={a.ghostDanger} disabled={busy === x.id} onClick={() => onDisconnect(x)}>{busy === x.id ? "Đang ngắt…" : "Ngắt kết nối"}</button>
                </>
              ) : (
                <>
                  <div className={a.itemMain}>
                    <span className={a.name}>{PLATFORM_LABEL[p]}</span>
                    <span className={a.state}>{FORMATS[p]}</span>
                  </div>
                  {BETA_LOCKED.includes(p) ? <span className={a.off} title={BETA_LOCK_NOTE}>🔒 Chỉ có ở bản chính thức</span> : configured[p] ? <a className={a.connect} href={startUrl(p, channel.id)}>{`Kết nối ${PLATFORM_LABEL[p]}`}</a> : <span className={a.off} title="Chưa cấu hình trên máy chủ">Chưa bật</span>}
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function PlatformCard({ platform: p, accounts: all, ready, busy, onDisconnect }: { platform: Platform; accounts: AccountItem[]; ready: boolean; busy: string | null; onDisconnect: (x: AccountItem) => void }) {
  const accounts = BETA_LOCKED.includes(p) ? [] : all;
  const has = accounts.length > 0;
  return (
    <section className={a.card} data-p={p}>
      <header className={a.cardHead}>
        <span className={a.logo}><PlatformIcon platform={p} size={26} /></span>
        <div className={a.cardTitle}>
          <strong>{PLATFORM_LABEL[p]}</strong>
          <span className={a.formats}>{FORMATS[p]}</span>
        </div>
        {has && <span className={a.count}>{COUNT[unitOf(p)](accounts.length)}</span>}
        {BETA_LOCKED.includes(p) ? (
          <span className={a.off} title={BETA_LOCK_NOTE}>🔒 Chỉ có ở bản chính thức</span>
        ) : ready ? (
          <a className={a.cardAdd} href={startUrl(p)} title={p === "linkedin" ? "Kết nối lại hoặc thêm tài khoản" : ADD_TITLE[unitOf(p)]}>
            ＋ <span>{p === "linkedin" && has ? "Kết nối lại" : "Thêm"}</span>
          </a>
        ) : (
          <span className={a.off} title="Chưa cấu hình trên máy chủ">Chưa bật</span>
        )}
      </header>
      <p className={a.hint}>{HINT[p]}</p>
      {has ? (
        <ul className={a.list}>
          {accounts.map((x) => (
            <li key={x.id} className={a.item}>
              <Avatar id={x.id} name={x.accountName ?? x.accountId} />
              <div className={a.itemMain}>
                <span className={a.name} data-i18n-skip>{x.accountName ?? x.accountId}</span>
                <span className={a.state}>
                  {x.status === "revoked" ? <span className={s.dot} data-s="failed">Cần kết nối lại</span> : x.reconnectBy ? <ReconnectBy iso={x.reconnectBy} /> : <span className={s.dot} data-s="published">Đang hoạt động</span>}
                </span>
                {x.status === "revoked" && x.lastError && <span className={a.err} data-i18n-skip>{x.lastError}</span>}
              </div>
              {x.status === "revoked" && ready && <a className={a.ghost} href={startUrl(p)}>Kết nối lại</a>}
              <button className={a.ghostDanger} disabled={busy === x.id} onClick={() => onDisconnect(x)}>{busy === x.id ? "Đang ngắt…" : "Ngắt kết nối"}</button>
            </li>
          ))}
        </ul>
      ) : (
        <div className={a.empty}>
          <span>{EMPTY[unitOf(p)]}</span>
          {BETA_LOCKED.includes(p) ? (
            <span className={a.off}>{BETA_LOCK_NOTE}</span>
          ) : ready ? (
            <a className={a.connect} href={startUrl(p)}>Kết nối {PLATFORM_LABEL[p]}</a>
          ) : (
            <span className={a.off}>Chưa bật trên máy chủ</span>
          )}
        </div>
      )}
      {p === "instagram" && <InstagramSteps />}
    </section>
  );
}

/** Hướng dẫn ngắn cho người dùng trước khi kết nối Instagram (tài khoản phải là tài khoản chuyên nghiệp). */
export function InstagramSteps({ open = false }: { open?: boolean }) {
  return (
    <details className={a.guide} open={open}>
      <summary>Cách kết nối Instagram</summary>
      <ol>
        <li>Trong app Instagram: Cài đặt → Loại tài khoản và công cụ → <b>Chuyển sang tài khoản chuyên nghiệp</b> (chọn Nhà sáng tạo hoặc Doanh nghiệp). Miễn phí.</li>
        <li>Liên kết tài khoản Instagram đó với một Fanpage Facebook bạn quản lý: trong Fanpage vào Cài đặt → Tài khoản được liên kết → Instagram (hoặc trong Meta Business Suite).</li>
        <li>Bấm <b>Kết nối Instagram</b>, đăng nhập Facebook, chọn Fanpage đã liên kết và tài khoản Instagram rồi bấm Cho phép.</li>
        <li>Xong: tài khoản hiện ở đây. Video tối đa 15 phút được đăng thành Reels, ảnh thành bài ảnh. Instagram cho tối đa 100 bài mỗi 24 giờ.</li>
      </ol>
    </details>
  );
}

/** Hộp "Thêm kết nối": chọn nền tảng rồi chuyển sang trang đăng nhập của nền tảng đó. */
function AddConnection({ data, onClose }: { data: PublishData; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className={s.overlay} role="dialog" aria-modal="true" aria-label="Thêm kết nối" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={a.modal}>
        <div className={a.modalHead}>
          <div>
            <h3 className={a.h3}>Thêm kết nối</h3>
            <p className={a.sub}>Chọn nền tảng muốn kết nối. Bạn sẽ được chuyển sang trang đăng nhập của nền tảng đó để cấp quyền đăng bài.</p>
          </div>
          <button className={a.close} onClick={onClose} aria-label="Đóng">✕</button>
        </div>
        <div className={a.pickGrid}>
          {VISIBLE_PLATFORMS.map((p) => {
            const n = data.accounts.filter((x) => x.platform === p).length;
            const beta = BETA_LOCKED.includes(p);
            const ready = data.configured[p] && !beta;
            const body = (
              <>
                <span className={a.logo}><PlatformIcon platform={p} size={26} /></span>
                <span className={a.pickText}>
                  <strong>{PLATFORM_LABEL[p]}</strong>
                  <span className={a.formats}>{FORMATS[p]}</span>
                  <span className={a.pickState}>{beta ? `🔒 ${BETA_LOCK_NOTE}` : !ready ? "Chưa bật trên máy chủ" : n ? CONNECTED[unitOf(p)](n) : "Chưa kết nối"}</span>
                </span>
                {ready && <span className={a.arrow} aria-hidden>→</span>}
              </>
            );
            return ready ? (
              <a key={p} className={a.pick} href={startUrl(p)}>{body}</a>
            ) : (
              <div key={p} className={a.pick} aria-disabled="true">{body}</div>
            );
          })}
        </div>
        {VISIBLE_PLATFORMS.includes("instagram") && (
          <div className={a.modalFoot}>
            <InstagramSteps />
          </div>
        )}
      </div>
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
      <div className={s.panelTitle}>Chọn tài khoản muốn kết nối vào kênh này (mỗi kênh một tài khoản cho mỗi nền tảng)</div>
      {error && <div className={`${s.notice} ${s.err}`}>{error}</div>}
      {!pages && !error && <Spinner />}
      {pages && (
        <div className={s.form}>
          {pages.length === 0 && <p className={s.muted}>Tài khoản Facebook này không quản lý Page nào có quyền đăng bài.</p>}
          {pages.map((p) => (
            <label key={p.id} className={s.check}>
              <input
                type="radio"
                name="page"
                checked={chosen.has(p.id)}
                onChange={() => setChosen(new Set([p.id]))}
              />
              <span data-i18n-skip>{p.name}</span>
            </label>
          ))}
          <div className={s.row}>
            <button className={`${s.btn} ${s.primary}`} disabled={busy || chosen.size === 0} onClick={save}>{busy ? "Đang lưu…" : "Kết nối"}</button>
            <button className={s.btn} disabled={busy} onClick={() => void onDone()}>Bỏ qua</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Ảnh đại diện thật lấy từ nền tảng (qua máy chủ Cerno); chưa tải xong hoặc không có ảnh thì hiện chữ cái đầu. */
function Avatar({ id, name }: { id: string; name: string }) {
  const [ok, setOk] = useState(true);
  return (
    <span className={a.avatar} aria-hidden data-i18n-skip>
      {initial(name)}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {ok && <img className={a.avatarImg} src={`/api/publish/accounts/${id}/avatar`} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setOk(false)} />}
    </span>
  );
}
