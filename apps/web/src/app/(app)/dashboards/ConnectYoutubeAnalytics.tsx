"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useDialog } from "@/components/ui/DialogProvider";
import { Spinner } from "@/components/Spinner";
import { vnDateTime } from "@/lib/format/vn-time";
import dash from "./dashboards.module.css";

interface Connection {
  id: string;
  provider: string;
  account_name: string | null;
  status: "active" | "revoked";
  last_error: string | null;
  last_synced_at: string | null;
}

const OAUTH_ERRORS: Record<string, string> = {
  denied: "Bạn đã từ chối cấp quyền nên chưa kết nối được.",
  missing_scope: "Cần đồng ý cả hai quyền (xem kênh và xem số liệu YouTube Analytics). Hãy kết nối lại và giữ nguyên các ô được tích.",
  no_account: "Tài khoản Google này chưa có kênh YouTube. Hãy chọn đúng tài khoản/kênh khi kết nối.",
  not_configured: "Tính năng này chưa được bật trên máy chủ. Liên hệ quản trị.",
  session: "Phiên đăng nhập đã đổi trong lúc kết nối. Hãy thử lại.",
  state: "Yêu cầu kết nối đã hết hạn. Hãy thử lại.",
  revoked: "Quyền truy cập đã bị thu hồi hoặc hết hạn. Hãy kết nối lại.",
};

/**
 * Kết nối tài khoản YouTube của chủ kênh để lấy chỉ số chuyên sâu (YouTube Analytics): thời gian xem, người đăng ký mới, nguồn truy cập...
 * Người dùng đồng ý quyền riêng trên trang của Google; Cerno chỉ ĐỌC. Dữ liệu tự cập nhật mỗi ngày.
 */
export function ConnectYoutubeAnalytics({ ready }: { ready: boolean }) {
  const router = useRouter();
  const dialog = useDialog();
  const [items, setItems] = useState<Connection[] | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/oauth/connections", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      setItems(res.ok ? ((json.connections as Connection[]) ?? []).filter((c) => c.provider === "google_youtube") : []);
    } catch {
      setItems([]);
    }
  }, []);

  useEffect(() => {
    void load();
    // Kết quả của lần kết nối vừa xong nằm trên địa chỉ; đọc rồi xóa để tải lại trang không hiện lại.
    const q = new URLSearchParams(window.location.search);
    const err = q.get("oauth_error");
    if (err) setNotice({ text: OAUTH_ERRORS[err] ?? "Không kết nối được. Hãy thử lại.", tone: "err" });
    else if (q.get("connected") === "google_youtube") setNotice(q.get("sync") === "failed" ? { text: "Đã kết nối, nhưng lần lấy dữ liệu đầu tiên chưa xong. Bấm Cập nhật để thử lại.", tone: "err" } : { text: "Đã kết nối YouTube Analytics và lấy dữ liệu xong.", tone: "ok" });
    if (err || q.has("connected")) {
      for (const k of ["oauth_error", "connected", "sync"]) q.delete(k);
      const rest = q.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${rest ? `?${rest}` : ""}`);
      router.refresh();
    }
  }, [load, router]);

  async function sync(id: string) {
    setBusy(id);
    setNotice(null);
    try {
      const res = await fetch("/api/oauth/connections", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) setNotice({ text: json.error ?? "Không đồng bộ được.", tone: "err" });
      else setNotice({ text: `Đã cập nhật ${json.days} ngày và ${json.videos} video.`, tone: "ok" });
    } catch {
      setNotice({ text: "Lỗi mạng, thử lại sau.", tone: "err" });
    } finally {
      setBusy(null);
      await load();
      router.refresh();
    }
  }

  async function disconnect(c: Connection) {
    const ok = await dialog.confirm({
      title: "Ngắt kết nối YouTube Analytics?",
      message: `Cerno sẽ ngừng đọc số liệu của kênh "${c.account_name ?? "YouTube"}" và thu hồi quyền ở Google. Dữ liệu đã lấy vẫn được giữ trong các nguồn; hãy xóa nguồn nếu bạn muốn xóa luôn.`,
      confirmText: "Ngắt kết nối",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(c.id);
    try {
      const res = await fetch(`/api/oauth/connections?id=${encodeURIComponent(c.id)}`, { method: "DELETE" });
      if (!res.ok) setNotice({ text: "Không ngắt kết nối được.", tone: "err" });
    } finally {
      setBusy(null);
      await load();
    }
  }

  return (
    <div>
      {ready ? (
        <a className={dash.ghost} href="/api/oauth/google_youtube/start?return=/sources" style={{ textDecoration: "none" }}>{items?.length ? "Kết nối thêm kênh" : "Kết nối YouTube Analytics"}</a>
      ) : (
        <button className={dash.ghost} disabled title="Chưa bật tính năng này trên máy chủ">Kết nối YouTube Analytics</button>
      )}
      {notice && <p role={notice.tone === "err" ? "alert" : "status"} style={{ margin: "8px 0 0", fontSize: 12.5, color: notice.tone === "err" ? "var(--red, #dc2626)" : "var(--green, #059669)" }}>{notice.text}</p>}
      {items && items.length > 0 && (
        <ul style={{ listStyle: "none", margin: "10px 0 0", padding: 0, display: "grid", gap: 8 }}>
          {items.map((c) => (
            <li key={c.id} style={{ fontSize: 12.5 }}>
              <div><strong data-i18n-skip>{c.account_name ?? "YouTube"}</strong> · {c.status === "revoked" ? "Cần kết nối lại" : c.last_synced_at ? `Cập nhật ${vnDateTime(c.last_synced_at)}` : "Chưa có dữ liệu"}</div>
              {c.last_error && <div style={{ color: "var(--red, #dc2626)" }} data-i18n-skip>{c.last_error}</div>}
              <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                {c.status === "revoked" ? (
                  ready && <a className={dash.ghost} href="/api/oauth/google_youtube/start?return=/sources" style={{ textDecoration: "none" }}>Kết nối lại</a>
                ) : (
                  <button className={dash.ghost} onClick={() => sync(c.id)} disabled={busy !== null}>{busy === c.id ? <><Spinner size={12} inline />Đang xử lý…</> : "Cập nhật"}</button>
                )}
                <button className={dash.ghost} onClick={() => disconnect(c)} disabled={busy !== null}>Ngắt kết nối</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
