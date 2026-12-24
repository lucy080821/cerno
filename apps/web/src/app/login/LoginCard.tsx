"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import { ADMIN_NEXT, NEXT_COOKIE } from "@/lib/auth/next";
import { sharedCookieOptions } from "@/lib/supabase/cookie-options";
import { suggestEmail } from "@/lib/auth/email-typo";
import { LogoMark } from "@/components/Logo";
import { Spinner } from "@/components/Spinner";
import { site } from "@/lib/site";
import styles from "./login.module.css";

// Chỉ xin quyền "drive.file" (không nhạy cảm): chỉ truy cập file người dùng chọn qua Picker.
const SCOPE = "https://www.googleapis.com/auth/drive.file";
/** Thời gian chờ trước khi cho gửi lại mã (giây). */
const RESEND_AFTER = 60;

function clock(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

/**
 * Thẻ đăng nhập: Google hoặc mã một lần gửi qua email (ai cũng dùng được).
 * Bước "code" thay cả nội dung thẻ bằng màn "Kiểm tra hộp thư".
 * `adminRoot` = địa chỉ host gốc, chỉ truyền khi thẻ nằm ở cổng admin.cerno.cloud: Google phải quay về host gốc (địa chỉ duy nhất đã khai báo
 * ở Supabase; phiên dùng chung cookie) rồi `/auth/callback` đưa lại về trang quản trị.
 */
export function LoginCard({ next, top, footer, adminRoot }: { next?: string; top?: ReactNode; footer?: ReactNode; adminRoot?: string }) {
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"" | "google" | "send" | "verify">("");
  const [err, setErr] = useState("");
  const [left, setLeft] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);

  const suggestion = step === "email" && email.includes("@") ? suggestEmail(email) : null;

  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  useEffect(() => {
    if (step === "code") codeRef.current?.focus();
  }, [step]);

  async function google() {
    setBusy("google");
    setErr("");
    // Nhớ trang cần quay lại (cookie ngắn hạn, không đưa vào redirectTo vì Supabase so khớp chính xác danh sách URL cho phép).
    const back = adminRoot ? ADMIN_NEXT : next;
    const domain = adminRoot ? sharedCookieOptions(window.location.hostname)?.domain : undefined;
    if (back) document.cookie = `${NEXT_COOKIE}=${encodeURIComponent(back)}; path=/; max-age=600; samesite=lax${domain ? `; domain=${domain}` : ""}`;
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${adminRoot ?? window.location.origin}/auth/callback`,
        // offline + consent: để Google trả refresh token, server dùng đồng bộ Sheets khi bạn không online. Trang quản trị không cần quyền Drive.
        ...(adminRoot ? { queryParams: { prompt: "select_account" } } : { scopes: SCOPE, queryParams: { access_type: "offline", prompt: "consent" } }),
      },
    });
    if (error) {
      setErr(error.message);
      setBusy("");
    }
  }

  async function sendCode(): Promise<boolean> {
    setBusy("send");
    setErr("");
    let ok = false;
    try {
      const res = await fetch("/api/auth/otp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) setErr(json.error ?? "Không gửi được mã. Thử lại nhé.");
      else ok = true;
    } catch {
      setErr("Không gửi được mã. Thử lại nhé.");
    }
    setBusy("");
    if (ok) setLeft(RESEND_AFTER);
    return ok;
  }

  async function submitEmail(e: React.FormEvent) {
    e.preventDefault();
    if (await sendCode()) {
      setCode("");
      setStep("code");
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy("verify");
    setErr("");
    const { error } = await createClient().auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: "email" });
    if (error) {
      setErr("Mã không đúng hoặc đã hết hạn.");
      setBusy("");
      return;
    }
    if (adminRoot) window.location.reload();
    else window.location.assign(next ?? "/apps");
  }

  function back() {
    setStep("email");
    setErr("");
    setCode("");
  }

  if (step === "code") {
    return (
      <div className={`${styles.card} ${styles.enter}`} key="code">
        <form className={styles.inbox} onSubmit={verify}>
          <Envelope />
          <h1 className={styles.inboxTitle}>Kiểm tra hộp thư</h1>
          <p className={styles.inboxSub}>Chúng tôi đã gửi mã đăng nhập tới</p>
          <p className={styles.inboxEmail} data-i18n-skip>{email.trim().toLowerCase()}</p>
          <p className={styles.inboxFine}>Mã có hiệu lực trong ít phút · nhớ xem cả thư rác</p>
          {adminRoot && <p className={styles.inboxFine}>Không nhận được mã? Kiểm tra lại email, hoặc nhờ chủ sở hữu thêm bạn vào đội ngũ admin.</p>}

          <label className={styles.srOnly} htmlFor="otp-code">Nhập mã trong email</label>
          <input
            id="otp-code"
            ref={codeRef}
            className={`${styles.input} ${styles.code}`}
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            maxLength={8}
            placeholder="••••••"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          />
          {err && <p className={styles.error} role="alert">{err}</p>}
          <button className={styles.primary} type="submit" disabled={busy !== "" || code.length < 6}>
            {busy === "verify" ? <Spinner size={16} inline /> : "Đăng nhập"}
          </button>

          <div className={styles.pair}>
            <a className={styles.soft} href="https://mail.google.com/mail/u/0/#inbox" target="_blank" rel="noopener noreferrer">
              <GmailIcon />Mở Gmail
            </a>
            <a className={styles.soft} href="https://outlook.live.com/mail/0/" target="_blank" rel="noopener noreferrer">
              <OutlookIcon />Mở Outlook
            </a>
          </div>
        </form>

        <div className={styles.foot}>
          <button type="button" className={styles.link} onClick={back}>
            <span aria-hidden>←</span> Dùng email khác
          </button>
          {left > 0 ? (
            <span className={styles.wait}>{`Gửi lại sau ${clock(left)}`}</span>
          ) : (
            <button type="button" className={styles.link} onClick={() => void sendCode()} disabled={busy !== ""}>
              {busy === "send" ? <Spinner size={12} inline /> : "Gửi lại mã"}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`${styles.card} ${styles.enter}`} key="email">
      <div className={styles.head}>
        <LogoMark size={34} />
        <h1>{adminRoot ? "Đăng nhập trang quản trị" : `Đăng nhập vào ${site.name}`}</h1>
        <p className={styles.sub}>Không cần mật khẩu. Dùng Google hoặc nhận mã qua email.</p>
      </div>

      {top}

      <button className={styles.soft} onClick={google} disabled={busy !== ""} type="button">
        {busy === "google" ? <><Spinner size={14} inline />Đang chuyển tới Google…</> : <><GoogleIcon />Tiếp tục với Google</>}
      </button>

      <div className={styles.or}><span>hoặc</span></div>

      <form className={styles.form} onSubmit={submitEmail}>
        <label className={styles.label} htmlFor="otp-email">Email</label>
        <input
          id="otp-email"
          className={styles.input}
          type="email"
          autoComplete="email"
          required
          placeholder="ten@congty.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={busy === "send"}
        />
        {suggestion && (
          <p className={styles.hint}>
            Có phải ý bạn là{" "}
            <button type="button" className={styles.suggest} onClick={() => setEmail(suggestion)} data-i18n-skip>
              {suggestion}
            </button>
            ?
          </p>
        )}
        {err && <p className={styles.error} role="alert">{err}</p>}
        <button className={styles.primary} type="submit" disabled={busy !== "" || !email.trim()}>
          {busy === "send" ? <Spinner size={16} inline /> : "Gửi mã đăng nhập"}
        </button>
        <p className={styles.note}>
          {adminRoot
            ? "Chỉ tài khoản đã được cấp quyền quản trị mới vào được. Bước tiếp theo là mã 6 số từ ứng dụng xác thực."
            : "Chưa có tài khoản thì Cerno tự tạo. Muốn chọn file Google Sheets làm nguồn dữ liệu, bạn cần đăng nhập bằng Google (cùng email thì vẫn là một tài khoản)."}
        </p>
      </form>

      {footer && <><div className={styles.rule} /><div className={styles.fine}>{footer}</div></>}
    </div>
  );
}

function Envelope() {
  return (
    <svg className={styles.envelope} width="76" height="56" viewBox="0 0 76 56" aria-hidden>
      <rect x="2" y="6" width="62" height="42" rx="5" fill="#fff" stroke="#c9ccd8" strokeWidth="2.5" />
      <path d="M4 9 L33 30 L62 9" fill="none" stroke="#c9ccd8" strokeWidth="2.5" strokeLinejoin="round" />
      <circle cx="62" cy="44" r="11" fill="var(--brand-b, #19c3b1)" stroke="#fff" strokeWidth="3" />
      <path d="M56.8 44.2 L60.4 47.6 L67 40.8" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" />
      <path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
    </svg>
  );
}

function GmailIcon() {
  return (
    <svg width="18" height="14" viewBox="0 0 24 18" aria-hidden>
      <path fill="#4285F4" d="M1.6 18h3.8V8.7L0 4.6v11.8C0 17.3.7 18 1.6 18z" />
      <path fill="#34A853" d="M18.6 18h3.8c.9 0 1.6-.7 1.6-1.6V4.6l-5.4 4.1z" />
      <path fill="#FBBC04" d="M18.6 1.6v7.1L24 4.6V2.4C24 .4 21.7-.7 20.1.5z" />
      <path fill="#EA4335" d="M5.4 8.7V1.6L12 6.5l6.6-4.9v7.1L12 13.6z" />
      <path fill="#C5221F" d="M0 2.4v2.2l5.4 4.1V1.6L3.9.5C2.3-.7 0 .4 0 2.4z" />
    </svg>
  );
}

function OutlookIcon() {
  return (
    <svg width="18" height="16" viewBox="0 0 24 21" aria-hidden>
      <rect x="7" y="1" width="17" height="19" rx="2" fill="#28a8ea" />
      <rect x="7" y="1" width="17" height="9" rx="2" fill="#50d9ff" />
      <rect x="0" y="4" width="13" height="13" rx="2" fill="#0a64c4" />
      <ellipse cx="6.5" cy="10.5" rx="3" ry="3.6" fill="none" stroke="#fff" strokeWidth="1.8" />
    </svg>
  );
}
