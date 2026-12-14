"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Icon } from "./icons";
import s from "./admin.module.css";

/**
 * Xác thực hai lớp bằng ứng dụng TOTP (Google/Microsoft Authenticator, Authy, 1Password, Aegis...). Chưa đăng ký thì hiện mã QR để quét,
 * đã đăng ký thì chỉ hỏi mã 6 số. Mất thiết bị: chỉ khôi phục bằng SQL trên Supabase (docs/admin-panel.md).
 */
export function MfaGate({ mode, factorId }: { mode: "enroll" | "verify"; factorId?: string }) {
  const [id, setId] = useState(factorId ?? "");
  const [qr, setQr] = useState("");
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (mode !== "enroll") return;
    let alive = true;
    (async () => {
      const sb = createClient();
      // Dọn yếu tố chưa xác nhận còn sót từ lần trước (nếu không, enroll báo trùng tên).
      const { data: list } = await sb.auth.mfa.listFactors();
      for (const f of list?.all ?? []) if (f.status === "unverified") await sb.auth.mfa.unenroll({ factorId: f.id });
      const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: `Cerno admin ${Date.now() % 100000}` });
      if (!alive) return;
      if (error || !data) {
        setErr("Không tạo được mã QR. Kiểm tra đã bật MFA (TOTP) trong Supabase → Authentication.");
        return;
      }
      setId(data.id);
      setQr(data.totp.qr_code);
      setSecret(data.totp.secret);
    })();
    return () => {
      alive = false;
    };
  }, [mode]);

  const submit = async () => {
    if (busy || !/^\d{6}$/.test(code)) return;
    setBusy(true);
    setErr("");
    const sb = createClient();
    const { data: ch, error: e1 } = await sb.auth.mfa.challenge({ factorId: id });
    if (e1 || !ch) {
      setBusy(false);
      setErr("Không bắt đầu được phiên xác thực. Thử lại.");
      return;
    }
    const { error: e2 } = await sb.auth.mfa.verify({ factorId: id, challengeId: ch.id, code });
    if (e2) {
      setBusy(false);
      setCode("");
      setErr("Mã không đúng hoặc đã hết hạn. Nhập mã mới từ ứng dụng.");
      return;
    }
    window.location.reload();
  };

  return (
    <div className={s.form}>
      {mode === "enroll" ? (
        <>
          <p className={s.hint}>1. Mở ứng dụng xác thực trên điện thoại (Google Authenticator, Microsoft Authenticator, Authy, 1Password…) và quét mã QR.</p>
          {qr ? (
            <div className={s.qr}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr} alt="Mã QR đăng ký ứng dụng xác thực" />
            </div>
          ) : (
            <p className={s.hint}>Đang tạo mã QR…</p>
          )}
          {secret ? <div className={s.secret}>Không quét được? Nhập tay khoá: {secret}</div> : null}
          <p className={s.hint}>2. Nhập mã 6 số ứng dụng hiện ra để xác nhận thiết bị này.</p>
        </>
      ) : (
        <p className={s.hint}>Nhập mã 6 số từ ứng dụng xác thực đã đăng ký.</p>
      )}
      <div className={s.input}>
        <Icon name="shield" />
        <input
          className={s.code}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="••••••"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          aria-label="Mã xác thực 6 số"
          disabled={mode === "enroll" && !qr}
        />
      </div>
      {err ? <div className={`${s.msg} ${s.msgBad}`}>{err}</div> : null}
      <div className={s.btnRow}>
        <button type="button" className={s.btn} onClick={submit} disabled={busy || code.length !== 6 || !id}>
          {busy ? "Đang kiểm tra…" : mode === "enroll" ? "Xác nhận thiết bị" : "Vào trang quản trị"}
        </button>
      </div>
    </div>
  );
}
