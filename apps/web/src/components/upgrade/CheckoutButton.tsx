"use client";

import { useState } from "react";
import { useDialog } from "@/components/ui/DialogProvider";
import u from "./upgrade.module.css";

/**
 * Nút "Nâng cấp": tạo đơn PayOS rồi chuyển sang trang thanh toán. Chưa đăng nhập thì sang trang đăng nhập;
 * chưa mở thanh toán tự động (chưa có khoá) thì rơi về liên hệ `fallbackHref`.
 */
export function CheckoutButton({ fallbackHref, priceText }: { fallbackHref: string; priceText: string }) {
  const dialog = useDialog();
  const [busy, setBusy] = useState(false);

  async function go() {
    setBusy(true);
    try {
      const res = await fetch("/api/billing/checkout", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const json = (await res.json().catch(() => ({}))) as { checkoutUrl?: string; error?: string; code?: string };
      if (res.status === 401) {
        window.location.assign("/login?next=/upgrade");
        return;
      }
      if (res.ok && json.checkoutUrl) {
        window.location.assign(json.checkoutUrl);
        return;
      }
      if (json.code === "not_configured") {
        window.location.assign(fallbackHref);
        return;
      }
      await dialog.alert({ title: "Chưa nâng cấp được", message: json.error ?? "Không tạo được đơn thanh toán, thử lại sau." });
    } catch {
      await dialog.alert({ title: "Chưa nâng cấp được", message: "Lỗi mạng, thử lại sau." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" className={`${u.btn} ${u.big}`} onClick={() => void go()} disabled={busy}>
      {busy ? "Đang chuyển đến thanh toán…" : `Nâng cấp · ${priceText}/tháng`}
    </button>
  );
}
