"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Spinner } from "@/components/Spinner";
import { appHref, cleanHost, configuredRootDomain } from "@/lib/verticals/registry";
import dash from "./dashboards.module.css";
import tpl from "./templates.module.css";
import styles from "./import-orders.module.css";

interface Connected { sourceId: string; channelTitle: string; videos: number; truncated: boolean }

/**
 * Kết nối kênh YouTube bằng link: Cerno lấy số liệu CÔNG KHAI của các video (lượt xem, thích, bình luận, thời lượng) và lưu thành nguồn
 * dữ liệu, rồi tự cập nhật mỗi ngày. Không cần đăng nhập Google thêm.
 */
export function ConnectYoutube({ label = "Kết nối kênh YouTube", ready = true, onDone }: { label?: string; ready?: boolean; onDone?: (id: string) => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<Connected | null>(null);
  // Khóa YouTube chỉ cấu hình ở tên miền chính: ở subdomain chưa có khóa thì nút đưa người dùng sang tên miền chính để kết nối
  // (nguồn lưu theo tài khoản nên dùng được ở mọi subdomain).
  const [rootHref, setRootHref] = useState<string | null>(null);
  useEffect(() => {
    if (ready) return;
    const { protocol, hostname, port } = window.location;
    const root = configuredRootDomain();
    const href = appHref(null, "/sources", { protocol, hostname, port }, root);
    setRootHref(href && root && cleanHost(hostname) !== root ? href : null);
  }, [ready]);

  const close = () => {
    if (busy) return;
    setOpen(false);
    setError("");
    setInput("");
    if (done) {
      router.refresh();
      onDone?.(done.sourceId);
    }
    setDone(null);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/youtube/connect", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input: input.trim() }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) setError(json.error ?? "Không kết nối được kênh.");
      else setDone(json as Connected);
    } catch {
      setError("Lỗi mạng, thử lại sau.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {!ready && rootHref ? (
        <a className={dash.ghost} href={rootHref} style={{ textDecoration: "none" }}>Kết nối ở tên miền chính</a>
      ) : (
        <button className={dash.ghost} onClick={() => setOpen(true)} disabled={!ready} title={ready ? undefined : "Chưa bật tính năng này trên máy chủ"}>{label}</button>
      )}
      {open && (
        <div className={tpl.backdrop} onMouseDown={(e) => e.target === e.currentTarget && close()}>
          <div className={tpl.dialog} role="dialog" aria-modal="true" aria-labelledby="yt-title">
            {busy && (
              <div className={tpl.busy}>
                <Spinner size={22} />
                <span>Đang lấy số liệu kênh…</span>
              </div>
            )}
            <h2 id="yt-title" className={tpl.dialogTitle}>Kết nối kênh YouTube</h2>
            {done ? (
              <>
                <p className={styles.done}>{`Đã kết nối kênh "${done.channelTitle}" với ${done.videos} video.`}{done.truncated && " Kênh có nhiều video hơn giới hạn nên chỉ lấy các video mới nhất."}</p>
                <p className={tpl.sub}>Bước tiếp theo: vào Mẫu dashboard, chọn mẫu "Kênh YouTube", các cột đã tự khớp.</p>
                <div className={tpl.actions}>
                  <button className={dash.primary} onClick={close}>Xong</button>
                </div>
              </>
            ) : (
              <form onSubmit={submit}>
                <p className={tpl.sub}>Dán link kênh, ví dụ youtube.com/@tenkenh. Cerno chỉ đọc số liệu công khai của kênh, không cần quyền truy cập tài khoản YouTube của bạn.</p>
                <input className={tpl.select} style={{ width: "100%" }} value={input} maxLength={300} placeholder="youtube.com/@tenkenh" aria-label="Link kênh YouTube" autoFocus onChange={(e) => setInput(e.target.value)} />
                {error && <p className={tpl.error} role="alert">{error}</p>}
                <div className={tpl.actions}>
                  <button type="button" className={dash.ghost} onClick={close} disabled={busy}>Hủy</button>
                  <button type="submit" className={dash.primary} disabled={!input.trim() || busy}>Kết nối</button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
