"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useDialog } from "@/components/ui/DialogProvider";
import s from "./admin.module.css";

/** Đổi gói một workspace: nâng Trả phí N tháng (cộng dồn), không hết hạn, hoặc hạ về Miễn phí. */
export function PlanControl({ id, name, plan, canEdit }: { id: string; name: string; plan: string; canEdit: boolean }) {
  const dialog = useDialog();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (!canEdit) return <span className={s.muted}>—</span>;

  const send = async (body: Record<string, unknown>, label: string) => {
    if (busy) return;
    if (!(await dialog.confirm({ title: label, message: `Workspace: ${name}`, confirmText: "Xác nhận", tone: body.plan === "free" ? "danger" : undefined }))) return;
    setBusy(true);
    try {
      const res = await fetch("/api/admin/plan", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ workspaceId: id, ...body }) });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) await dialog.alert({ title: "Không đổi được gói", message: j.error ?? "Lỗi không rõ." });
      else router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={s.btnRow}>
      <button type="button" className={`${s.btn} ${s.btnLine} ${s.btnSm}`} disabled={busy} onClick={() => send({ plan: "paid", months: 1 }, "Cộng 1 tháng Trả phí")}>+1 tháng</button>
      <button type="button" className={`${s.btn} ${s.btnLine} ${s.btnSm}`} disabled={busy} onClick={() => send({ plan: "paid", never: true }, "Đặt Trả phí không hết hạn")}>Vô hạn</button>
      {plan === "paid" ? <button type="button" className={`${s.btn} ${s.btnDanger} ${s.btnSm}`} disabled={busy} onClick={() => send({ plan: "free" }, "Hạ về gói Miễn phí")}>Hạ Free</button> : null}
    </div>
  );
}
