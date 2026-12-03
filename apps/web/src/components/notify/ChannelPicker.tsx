"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createTelegramLink, disconnectTelegram, fetchChannels, type ChannelStatus } from "@/lib/notify/channels-api";
import { useDialog } from "@/components/ui/DialogProvider";
import n from "@/components/editor/notify.module.css";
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
  const unavailable = !allowTelegram ? "Gửi qua Telegram chỉ có ở gói trả phí." : st && (!st.configured || st.migrationNeeded) ? "Telegram chưa được bật trên máy chủ này." : null;

  return (
    <div className={n.field}>
      <span>Gửi qua</span>
      <div className={n.radios}>
        <label className={n.check}>
          <input type="checkbox" checked disabled />
          <span>Email</span>
        </label>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <label className={n.check}>
            <input type="checkbox" checked={on} disabled={disabled || !!unavailable} onChange={(e) => toggle(e.target.checked)} />
            <span>Telegram</span>
          </label>
          <button type="button" className={n.linkBtn} onClick={() => setGuide(true)}>Hướng dẫn</button>
        </div>
      </div>
      {unavailable && <p className={n.sub}>{unavailable}</p>}
      {!unavailable && st && (
        <>
          {st.telegram ? (
            <p className={n.sub}>
              {`Telegram của bạn đã kết nối${st.telegram.label ? ` (${st.telegram.label})` : ""}. `}
              <button type="button" className={n.linkBtn} onClick={disconnect} disabled={busy}>Ngắt kết nối</button>
            </p>
          ) : (
            <p className={n.sub}>
              {on ? "Bạn chưa kết nối Telegram nên chưa nhận được tin qua Telegram. " : "Muốn nhận tin ở Telegram, hãy kết nối trước. "}
              <button type="button" className={n.linkBtn} onClick={connect} disabled={busy || waiting}>{waiting ? "Đang chờ bạn bấm Start trong Telegram…" : "Kết nối Telegram"}</button>
            </p>
          )}
          {on && !recipientsAreMe && <p className={n.sub}>Người nhận khác chỉ nhận qua Telegram khi họ tự kết nối Telegram bằng đúng email nhận thông báo; chưa kết nối thì họ vẫn nhận email.</p>}
        </>
      )}
      {guide && (
        <TelegramGuide
          onClose={() => setGuide(false)}
          onConnect={!unavailable && st && !st.telegram ? () => { setGuide(false); void connect(); } : undefined}
        />
      )}
    </div>
  );
}
