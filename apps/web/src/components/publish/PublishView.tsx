"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { publishHref, publishTabOf, type PublishTab } from "@/lib/shell/nav";
import type { AccountItem, ChannelItem, Platform, VideoItem } from "@/lib/publish/types";
import { PLATFORM_NAME, VISIBLE_PLATFORMS } from "@/lib/publish/types";
import { api, ApiError } from "./api";
import { Library } from "./Library";
import { Composer } from "./Composer";
import { CalendarView } from "./CalendarView";
import { PostsTable } from "./PostsTable";
import { Accounts } from "./Accounts";
import { AiSettings } from "./AiSettings";
import { refreshUsage, useLibraryStore } from "./library-store";
import s from "./publish.module.css";

const OAUTH_ERRORS: Record<string, string> = {
  denied: "Bạn đã từ chối cấp quyền nên chưa kết nối được.",
  missing_scope: "Thiếu quyền bắt buộc để đăng video. Hãy kết nối lại và giữ nguyên các quyền được tích.",
  no_account: "Không tìm thấy tài khoản để đăng (Fanpage, kênh YouTube, tài khoản TikTok hoặc LinkedIn).",
  no_instagram: "Không tìm thấy tài khoản Instagram chuyên nghiệp nào liên kết với Fanpage bạn đã chọn. Hãy liên kết Instagram với Fanpage (trong Meta Business Suite hoặc cài đặt Fanpage) rồi kết nối lại.",
  not_configured: "Nền tảng này chưa được cấu hình trên máy chủ. Liên hệ quản trị.",
  session: "Phiên đăng nhập đã đổi trong lúc kết nối. Hãy thử lại.",
  state: "Yêu cầu kết nối đã hết hạn. Hãy thử lại.",
  revoked: "Quyền truy cập đã bị thu hồi hoặc hết hạn. Hãy kết nối lại.",
  plan_limit: "Gói của bạn không cho kết nối thêm: đã hết số kênh, hoặc TikTok và Instagram chỉ có ở gói Trả phí. Hãy xoá một kênh hoặc nâng cấp gói.",
  failed: "Không kết nối được. Hãy thử lại.",
};

export interface PublishData {
  videos: VideoItem[] | null;
  accounts: AccountItem[];
  /** Kênh (nhóm tài khoản của một thương hiệu); null khi chưa chạy migration 0042. */
  channels: ChannelItem[] | null;
  configured: Record<Platform, boolean>;
  reload: () => Promise<void>;
}

/**
 * Trang Đăng bài: thư viện video → soạn bài (mỗi nền tảng caption riêng) → đăng ngay cả 3 hoặc hẹn giờ; lịch; trạng thái + số liệu;
 * tài khoản; cài đặt AI. Dữ liệu tải ở trình duyệt từ /api/publish/*.
 */
export function PublishView() {
  // Năm tab nằm ở thanh bên; tab đang mở lấy từ `?tab=` trên địa chỉ.
  const router = useRouter();
  const pathname = usePathname();
  const tab = publishTabOf(useSearchParams().get("tab"));
  const setTab = useCallback((t: PublishTab) => router.push(publishHref(t)), [router]);
  const [videos, setVideos] = useState<VideoItem[] | null>(null);
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [channels, setChannels] = useState<ChannelItem[] | null>(null);
  const [configured, setConfigured] = useState<Record<Platform, boolean>>({ facebook: false, youtube: false, tiktok: false, instagram: false, linkedin: false });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const reload = useCallback(async () => {
    try {
      const [v, a] = await Promise.all([api.videos(), api.accounts()]);
      setVideos(v.videos);
      useLibraryStore.getState().set(v.videos);
      refreshUsage();
      setAccounts(a.accounts);
      setChannels(a.channels);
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
      for (const k of ["oauth_error", "connected", "sync", "oauth_pick"]) q.delete(k);
      q.set("tab", "accounts");
      router.replace(`${pathname}?${q.toString()}`);
    }
  }, [reload, router, pathname]);

  const data: PublishData = { videos, accounts, channels, configured, reload };
  const video = open ? videos?.find((v) => v.id === open) ?? null : null;

  return (
    <div className={s.page} data-wide={tab === "library" || tab === "images" ? "1" : undefined}>
      {tab !== "library" && tab !== "images" && (
        <div className={s.head}>
          <div>
            <div className={s.title}>Đăng bài</div>
            <p className={s.lead}>
              Tải video (ngắn hoặc dài) hoặc ảnh, viết caption riêng cho từng nền tảng, rồi đăng ngay cùng lúc hoặc hẹn giờ lên{" "}
              <span data-i18n-skip>{VISIBLE_PLATFORMS.map((p) => PLATFORM_NAME[p]).join(", ")}</span>.
            </p>
          </div>
        </div>
      )}
      {error && <div className={`${s.notice} ${s.err}`} role="alert">{error}</div>}
      {notice && <div className={`${s.notice} ${notice.tone === "ok" ? s.ok : s.err}`} role="status">{notice.text}</div>}
      {tab === "library" && <Library key="video" data={data} media="video" onOpen={setOpen} onGoAccounts={() => setTab("accounts")} />}
      {tab === "images" && <Library key="image" data={data} media="image" onOpen={setOpen} onGoAccounts={() => setTab("accounts")} />}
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
          onGoTab={(t: PublishTab) => {
            setOpen(null);
            setTab(t);
          }}
        />
      )}
    </div>
  );
}
