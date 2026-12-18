"use client";

import { useEffect, useState } from "react";
import { useDialog } from "@/components/ui/DialogProvider";
import u from "./upgrade.module.css";

type State = { paid: boolean; planUntil: string | null; autoRenew: boolean; owner: boolean };

/** Hộp "Tự gia hạn" cho gói Trả phí: chưa đăng nhập hoặc đang gói Miễn phí thì không hiện gì. */
export function AutoRenew() {
  const dialog = useDialog();
  const [s, setS] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void fetch("/api/billing/auto-renew", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<State>) : null))
      .then((j) => j?.paid && setS(j))
      .catch(() => undefined);
  }, []);
  if (!s) return null;

  async function set(next: boolean) {
    if (!next && !(await dialog.confirm({ title: "Tắt tự gia hạn?", message: "Gói vẫn dùng đến hết hạn, sau đó về gói Miễn phí. Bạn có thể bật lại bất cứ lúc nào." }))) return;
    setBusy(true);
    try {
      const res = await fetch("/api/billing/auto-renew", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ autoRenew: next }) });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.ok) setS((p) => p && { ...p, autoRenew: next });
      else await dialog.alert({ title: "Chưa lưu được", message: json.error ?? "Thử lại sau." });
    } finally {
      setBusy(false);
    }
  }

  const day = s.planUntil ? new Date(s.planUntil).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : "";
  return (
    <section className={u.fine} style={{ margin: "0 0 24px" }} aria-label="Tự gia hạn">
      <h2 className={u.cmpTitle} style={{ marginTop: 0 }}>Gói của bạn</h2>
      <p>
        {day ? `Gói Trả phí đang dùng đến ${day}. ` : "Gói Trả phí không có ngày hết hạn. "}
        {s.autoRenew
          ? "Tự gia hạn đang bật: trước hạn 3 ngày Cerno gửi email kèm link chuyển khoản kỳ tiếp (không tự trừ tiền)."
          : "Tự gia hạn đang tắt: hết hạn thì workspace về gói Miễn phí."}
      </p>
      {s.owner && day && (
        <button type="button" className={u.btn} disabled={busy} onClick={() => void set(!s.autoRenew)}>
          {s.autoRenew ? "Tắt tự gia hạn" : "Bật tự gia hạn"}
        </button>
      )}
    </section>
  );
}
