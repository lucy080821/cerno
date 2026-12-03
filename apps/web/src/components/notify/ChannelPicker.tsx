"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createTelegramLink, disconnectTelegram, fetchChannels, type ChannelStatus } from "@/lib/notify/channels-api";
import { useDialog } from "@/components/ui/DialogProvider";
import s from "./channel-picker.module.css";
import { TelegramGuide } from "./TelegramGuide";

const POLL_MS = 3000;
const POLL_MAX = 40;

/**
 * Chọn kênh gửi: Email luôn bật (là kênh chính, có link huỷ nhận), Telegram là tuỳ chọn thêm.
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
    const ok = await dialog.confirm({ title: "Ngắt kết nối Telegram?", message: "Bạn sẽ không nhận tin qua Telegram nữa, vẫn nhận email như cài đặt.", confirmText: "Ngắt kết nối", tone: "danger" });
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

  const toggle = (checked: boolean) => onChange(checked ? ["email", "telegram"] : ["email"]);
  const unavailable = !allowTelegram ? "Gửi qua Telegram chỉ có ở gói trả phí." : st && !st.configured ? (st.missing?.length ? `Máy chủ còn thiếu cấu hình: ${st.missing.join(", ")}. Hãy thêm rồi triển khai lại. Máy chủ đang thấy: ${st.seen?.length ? st.seen.join(", ") : "không có biến TELEGRAM nào"}.` : "Telegram chưa được bật trên máy chủ này.") : st?.migrationNeeded ? "Chưa chạy migration 0031_notify_channels.sql trên Supabase nên chưa lưu được kết nối Telegram." : null;
  const tgOff = disabled || !!unavailable;
  const tgHint = unavailable ? "Chưa dùng được" : st?.telegram ? `Đã kết nối${st.telegram.label ? ` · ${st.telegram.label}` : ""}` : "Chưa kết nối";

  return (
    <div className={s.root}>
      <span className={s.label}>Gửi qua</span>
      <div className={s.cards}>
        <div className={`${s.card} ${s.cardOn}`} aria-label="Email, luôn bật" role="group">
          <span className={s.icon} aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m4 7 8 6 8-6" /></svg>
          </span>
          <span className={s.text}><span className={s.name}>Email</span><span className={s.hint}>Luôn bật</span></span>
          <span className={s.state} aria-hidden="true"><Tick /></span>
        </div>
        <button type="button" className={`${s.card} ${on && !tgOff ? s.cardOn : ""} ${unavailable ? s.cardOff : ""}`} aria-pressed={on && !tgOff} disabled={tgOff} onClick={() => toggle(!on)}>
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
                <span>{on ? "Bạn chưa kết nối Telegram nên chưa nhận được tin ở đó." : "Muốn nhận tin ở Telegram, hãy kết nối trước."}</span>
                <button type="button" className={s.btn} onClick={connect} disabled={busy || waiting}>{waiting ? "Đang chờ bạn bấm Start trong Telegram…" : "Kết nối Telegram"}</button>
              </>
            )}
            <button type="button" className={s.link} onClick={() => setGuide(true)}>Hướng dẫn</button>
          </div>
        )
      )}
      {!unavailable && st && on && !recipientsAreMe && <p className={s.note}>Người nhận khác chỉ nhận qua Telegram khi họ tự kết nối Telegram bằng đúng email nhận thông báo; chưa kết nối thì họ vẫn nhận email.</p>}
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
