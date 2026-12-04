"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toggleChannel } from "@/lib/notify/channels";
import { createTelegramLink, disconnectTelegram, fetchChannels, type ChannelStatus } from "@/lib/notify/channels-api";
import { useDialog } from "@/components/ui/DialogProvider";
import s from "./channel-picker.module.css";
import { TelegramGuide } from "./TelegramGuide";

const POLL_MS = 3000;
const POLL_MAX = 40;

/**
 * Chọn kênh gửi: Email và Telegram bật/tắt độc lập (chỉ Email, chỉ Telegram hoặc cả hai; luôn giữ ít nhất một kênh).
 * Telegram chỉ đến được người nhận đã tự nối Telegram bằng đúng email nhận thông báo; người đang xem nối của MÌNH ở đây.
 */
export function ChannelPicker({ value, onChange, allowTelegram, disabled, recipientsAreMe = true }: {
  value: string[];
  onChange(next: string[]): void;
  allowTelegram: boolean;
  disabled?: boolean;
  /** Người nhận chỉ là chính người dùng (luật/đăng ký của người không phải chủ). */
  recipientsAreMe?: boolean;
}) {
  const dialog = useDialog();
  const [st, setSt] = useState<ChannelStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [guide, setGuide] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const on = value.includes("telegram");
  const emailOn = value.includes("email");

  const load = useCallback(async () => {
    try {
      const s = await fetchChannels();
      setSt(s);
      return s;
    } catch {
      return null;
    }
  }, []);
  useEffect(() => {
    void load();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [load]);

  const connect = async () => {
    setBusy(true);
    try {
      const { url } = await createTelegramLink();
      window.open(url, "_blank", "noopener");
      setWaiting(true);
      let tries = 0;
      const tick = async () => {
        const s = await load();
        if (s?.telegram || ++tries >= POLL_MAX) {
          setWaiting(false);
          return;
        }
        timer.current = setTimeout(tick, POLL_MS);
      };
      timer.current = setTimeout(tick, POLL_MS);
    } catch (e) {
      await dialog.alert({ title: "Chưa kết nối được Telegram", message: e instanceof Error ? e.message : "Thử lại sau ít phút." });
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    const ok = await dialog.confirm({ title: "Ngắt kết nối Telegram?", message: "Bạn sẽ không nhận tin qua Telegram nữa. Cảnh báo/báo cáo nào đang chỉ gửi qua Telegram sẽ không tới được bạn cho tới khi bạn bật lại Email hoặc kết nối lại.", confirmText: "Ngắt kết nối", tone: "danger" });
    if (!ok) return;
    setBusy(true);
    try {
      await disconnectTelegram();
      await load();
    } catch (e) {
      await dialog.alert({ title: "Không ngắt được kết nối", message: e instanceof Error ? e.message : "Thử lại sau." });
    } finally {
      setBusy(false);
    }
  };

  const toggleTg = (checked: boolean) => onChange(toggleChannel(value, "telegram", checked));
  const unavailable = !allowTelegram ? "Gửi qua Telegram chỉ có ở gói trả phí." : st && !st.configured ? (st.missing?.length ? `Máy chủ thiếu hoặc sai định dạng cấu hình: ${st.missing.join(", ")}. Thêm vào bảng app_config trên Supabase.` : "Telegram chưa được bật trên máy chủ này.") : st?.migrationNeeded ? "Chưa chạy migration 0031_notify_channels.sql trên Supabase nên chưa lưu được kết nối Telegram." : null;
  const tgOff = disabled || !!unavailable;
  // Telegram không dùng được (gói/máy chủ) thì chỉ còn Email; bật Email lại thì bỏ Telegram khỏi lựa chọn.
  const toggleEmail = (checked: boolean) => {
    if (checked && tgOff) return onChange(["email"]);
    if (!checked && tgOff) return;
    onChange(toggleChannel(value, "email", checked));
  };
  const tgHint = unavailable ? "Chưa dùng được" : st?.telegram ? `Đã kết nối${st.telegram.label ? ` · ${st.telegram.label}` : ""}` : "Chưa kết nối";

  return (
    <div className={s.root}>
      <span className={s.label}>Gửi qua</span>
      <div className={s.cards}>
        <button type="button" className={`${s.card} ${emailOn ? s.cardOn : ""}`} aria-pressed={emailOn} disabled={disabled} onClick={() => toggleEmail(!emailOn)}>
          <span className={s.icon} aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m4 7 8 6 8-6" /></svg>
          </span>
          <span className={s.text}><span className={s.name}>Email</span><span className={s.hint}>{emailOn ? "Đang bật" : "Đang tắt"}</span></span>
          <span className={s.state} aria-hidden="true"><Tick /></span>
        </button>
        <button type="button" className={`${s.card} ${on && !tgOff ? s.cardOn : ""} ${unavailable ? s.cardOff : ""}`} aria-pressed={on && !tgOff} disabled={tgOff} onClick={() => toggleTg(!on)}>
          <span className={`${s.icon} ${s.iconTg}`} aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M21.4 4.1 2.9 11.2c-1.3.5-1.2 1.2-.2 1.5l4.7 1.5 1.8 5.6c.2.6.1.8.7.8.5 0 .7-.2 1-.5l2.3-2.2 4.8 3.5c.9.5 1.5.2 1.7-.8l3.1-14.7c.3-1.2-.5-1.8-1.4-1.4ZM8.5 13.7l9.7-6.1c.5-.3.9-.1.6.2l-8.1 7.3-.3 3.4-1.9-4.8Z" /></svg>
          </span>
          <span className={s.text}><span className={s.name}>Telegram</span><span className={`${s.hint} ${st?.telegram && !unavailable ? s.good : ""}`}>{tgHint}</span></span>
          <span className={s.state} aria-hidden="true"><Tick /></span>
        </button>
      </div>
      {unavailable ? (
        <div className={`${s.status} ${allowTelegram ? s.statusWarn : ""}`}>
          <span>{unavailable}</span>
          <button type="button" className={s.link} onClick={() => setGuide(true)}>Hướng dẫn</button>
        </div>
      ) : (
        st && (
          <div className={s.status}>
            {st.telegram ? (
              <>
                <span>Telegram của bạn đã kết nối. Tin sẽ gửi tới đó khi bật kênh Telegram.</span>
                <button type="button" className={s.btnGhost} onClick={disconnect} disabled={busy}>Ngắt kết nối</button>
              </>
            ) : (
              <>
                <span>{on ? (emailOn ? "Bạn chưa kết nối Telegram nên chưa nhận được tin ở đó." : "Bạn đang chỉ chọn Telegram nhưng chưa kết nối, nên sẽ không nhận được tin nào. Hãy kết nối Telegram hoặc bật lại Email.") : "Muốn nhận tin ở Telegram, hãy kết nối trước."}</span>
                <button type="button" className={s.btn} onClick={connect} disabled={busy || waiting}>{waiting ? "Đang chờ bạn bấm Start trong Telegram…" : "Kết nối Telegram"}</button>
              </>
            )}
            <button type="button" className={s.link} onClick={() => setGuide(true)}>Hướng dẫn</button>
          </div>
        )
      )}
      {!unavailable && st && on && !recipientsAreMe && <p className={s.note}>{emailOn ? "Người nhận khác chỉ nhận qua Telegram khi họ tự kết nối Telegram bằng đúng email nhận thông báo; chưa kết nối thì họ vẫn nhận email." : "Người nhận khác chỉ nhận được tin khi họ tự kết nối Telegram bằng đúng email nhận thông báo; ai chưa kết nối sẽ không nhận được gì. Bật thêm Email để không ai bị sót."}</p>}
      {guide && (
        <TelegramGuide
          onClose={() => setGuide(false)}
          onConnect={!unavailable && st && !st.telegram ? () => { setGuide(false); void connect(); } : undefined}
        />
      )}
    </div>
  );
}

function Tick() {
  return <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>;
}
