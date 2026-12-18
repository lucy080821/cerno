"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import legal from "@/components/legal/legal.module.css";
import u from "@/components/upgrade/upgrade.module.css";

type Status = "checking" | "pending" | "paid" | "failed" | "error";

const MAX_TRIES = 25;
const EVERY_MS = 3000;

/** Trang trở về sau khi thanh toán: hỏi trạng thái đơn vài lần (webhook của PayOS có thể đến sau vài giây). */
export function ReturnStatus({ order }: { order: string }) {
  const [status, setStatus] = useState<Status>("checking");
  const [until, setUntil] = useState<string | null>(null);

  useEffect(() => {
    if (!/^\d{1,15}$/.test(order)) {
      setStatus("error");
      return;
    }
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const ask = async () => {
      tries++;
      try {
        const res = await fetch(`/api/billing/status?order=${order}`, { cache: "no-store" });
        if (res.status === 401) return window.location.assign(`/login?next=/upgrade`);
        const json = (await res.json().catch(() => ({}))) as { status?: string; planUntil?: string | null };
        if (stopped) return;
        if (json.status === "paid") {
          setUntil(json.planUntil ?? null);
          return setStatus("paid");
        }
        if (json.status === "failed" || json.status === "cancelled") return setStatus("failed");
        setStatus("pending");
      } catch {
        if (stopped) return;
        setStatus("error");
      }
      if (tries < MAX_TRIES && !stopped) timer = setTimeout(ask, EVERY_MS);
    };
    void ask();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [order]);

  const day = until ? new Date(until).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : "";
  return (
    <main className={legal.page} style={{ maxWidth: 640, margin: "0 auto", padding: "64px 20px", textAlign: "center" }}>
      {status === "checking" || status === "pending" ? (
        <>
          <h1>Đang xác nhận thanh toán…</h1>
          <p>Thường mất vài giây sau khi ngân hàng báo đã nhận tiền. Bạn có thể để trang này mở.</p>
        </>
      ) : status === "paid" ? (
        <>
          <svg className={u.tick} viewBox="0 0 52 52" width="96" height="96" role="img" aria-label="Thanh toán thành công">
            <circle className={u.tickCircle} cx="26" cy="26" r="24" fill="none" />
            <path className={u.tickCheck} d="M14 27l8 8 16-17" fill="none" />
          </svg>
          <h1 className={u.tickTitle}>Thanh toán thành công</h1>
          <p>Cảm ơn bạn. Gói Trả phí đang dùng đến {day || "—"}. Trước khi hết hạn, Cerno sẽ gửi email kèm link gia hạn (bật hoặc tắt tự gia hạn ở trang Gói).</p>
          <p><Link href="/overview">Về trang tổng quan</Link></p>
        </>
      ) : status === "failed" ? (
        <>
          <h1>Thanh toán chưa thành công</h1>
          <p>Chưa có tiền được ghi nhận cho đơn này. Bạn có thể thử lại từ trang nâng cấp.</p>
          <p><Link href="/upgrade">Quay lại trang nâng cấp</Link></p>
        </>
      ) : (
        <>
          <h1>Không kiểm tra được đơn</h1>
          <p>Có thể đơn không tồn tại hoặc không thuộc workspace của bạn. Nếu bạn đã trả tiền, hãy liên hệ để được hỗ trợ.</p>
          <p><Link href="/upgrade">Quay lại trang nâng cấp</Link></p>
        </>
      )}
    </main>
  );
}
