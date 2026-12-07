"use client";

import { useCallback, useEffect, useState } from "react";
import type { AccountItem, Platform, VideoItem } from "@/lib/publish/types";
import { api, ApiError } from "./api";
import { Library } from "./Library";
import { Composer } from "./Composer";
import { CalendarView } from "./CalendarView";
import { PostsTable } from "./PostsTable";
import { Accounts } from "./Accounts";
import { AiSettings } from "./AiSettings";
import s from "./publish.module.css";

type Tab = "library" | "calendar" | "posts" | "accounts" | "ai";
const TABS: [Tab, string][] = [
  ["library", "Thư viện video"],
  ["calendar", "Lịch đăng"],
  ["posts", "Trạng thái và số liệu"],
  ["accounts", "Tài khoản"],
  ["ai", "Cài đặt AI"],
];

const OAUTH_ERRORS: Record<string, string> = {
  denied: "Bạn đã từ chối cấp quyền nên chưa kết nối được.",
  missing_scope: "Thiếu quyền bắt buộc để đăng video. Hãy kết nối lại và giữ nguyên các quyền được tích.",
  no_account: "Không tìm thấy tài khoản để đăng (Fanpage, kênh YouTube hoặc tài khoản TikTok).",
  not_configured: "Nền tảng này chưa được cấu hình trên máy chủ. Liên hệ quản trị.",
  session: "Phiên đăng nhập đã đổi trong lúc kết nối. Hãy thử lại.",
  state: "Yêu cầu kết nối đã hết hạn. Hãy thử lại.",
  revoked: "Quyền truy cập đã bị thu hồi hoặc hết hạn. Hãy kết nối lại.",
  failed: "Không kết nối được. Hãy thử lại.",
};

export interface PublishData {
  videos: VideoItem[] | null;
  accounts: AccountItem[];
  configured: Record<Platform, boolean>;
  reload: () => Promise<void>;
}

/**
 * Trang Đăng bài: thư viện video → soạn bài (mỗi nền tảng caption riêng) → đăng ngay cả 3 hoặc hẹn giờ; lịch; trạng thái + số liệu;
 * tài khoản; cài đặt AI. Dữ liệu tải ở trình duyệt từ /api/publish/*.
 */
export function PublishView() {
  const [tab, setTab] = useState<Tab>("library");
  const [videos, setVideos] = useState<VideoItem[] | null>(null);
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [configured, setConfigured] = useState<Record<Platform, boolean>>({ facebook: false, youtube: false, tiktok: false });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const reload = useCallback(async () => {
    try {
      const [v, a] = await Promise.all([api.videos(), api.accounts()]);
      setVideos(v.videos);
      setAccounts(a.accounts);
      setConfigured(a.configured);
      setError(null);
    } catch (e) {
      setVideos([]);
      setError(e instanceof ApiError ? e.message : "Không tải được dữ liệu.");
    }
    setVersion((x) => x + 1);
  }, []);

  useEffect(() => {
    void reload();
    // Kết quả kết nối tài khoản nằm trên địa chỉ: đọc rồi xoá để tải lại trang không hiện lại.
    const q = new URLSearchParams(window.location.search);
    const err = q.get("oauth_error");
    const picked = q.get("oauth_pick");
    if (err) setNotice({ text: OAUTH_ERRORS[err] ?? OAUTH_ERRORS.failed!, tone: "err" });
    else if (q.get("connected")) setNotice({ text: "Đã kết nối tài khoản.", tone: "ok" });
    if (picked) setPick(picked);
    if (err || picked || q.get("connected")) {
      setTab("accounts");
      for (const k of ["oauth_error", "connected", "sync", "oauth_pick"]) q.delete(k);
      const rest = q.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${rest ? `?${rest}` : ""}`);
    }
  }, [reload]);

  const data: PublishData = { videos, accounts, configured, reload };
  const video = open ? videos?.find((v) => v.id === open) ?? null : null;

  return (
    <div className={s.page}>
      <div className={s.head}>
        <div>
          <div className={s.title}>Đăng bài</div>
          <p className={s.lead}>Tải video đã hoàn chỉnh, viết caption riêng cho từng nền tảng, rồi đăng ngay cùng lúc lên Facebook Reels, YouTube Shorts và TikTok hoặc hẹn giờ.</p>
        </div>
      </div>
      {error && <div className={`${s.notice} ${s.err}`} role="alert">{error}</div>}
      {notice && <div className={`${s.notice} ${notice.tone === "ok" ? s.ok : s.err}`} role="status">{notice.text}</div>}
      <div className={s.tabs} role="tablist">
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={s.tab} onClick={() => setTab(k)}>
            {label}
            {k === "library" && videos && <span className={s.tabCount}>{videos.length}</span>}
            {k === "accounts" && <span className={s.tabCount}>{accounts.length}</span>}
          </button>
        ))}
      </div>
      {tab === "library" && <Library data={data} onOpen={setOpen} onGoAccounts={() => setTab("accounts")} />}
      {tab === "calendar" && <CalendarView version={version} onOpen={setOpen} />}
      {tab === "posts" && <PostsTable version={version} onOpen={setOpen} onChanged={reload} />}
      {tab === "accounts" && <Accounts data={data} pick={pick} onPicked={() => setPick(null)} />}
      {tab === "ai" && <AiSettings />}
      {video && (
        <Composer
          video={video}
          accounts={accounts}
          onClose={() => setOpen(null)}
          onSaved={reload}
          onGoTab={(t) => {
            setOpen(null);
            setTab(t);
          }}
        />
      )}
    </div>
  );
}
