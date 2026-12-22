"use client";

import type { SettingsData } from "./SettingsView";
import { useSave } from "./use-save";
import p from "@/components/publish/publish.module.css";
import s from "./settings.module.css";

const ITEMS = [
  { id: "failed", label: "Bài đăng bị lỗi", hint: "Khi một bài lỗi hẳn và Cerno không tự thử lại nữa, kèm lý do. Nhiều bài lỗi cùng lúc gộp vào một email." },
  { id: "expiring", label: "Kết nối sắp hết hạn", hint: "Báo trước 7 ngày với nền tảng phải kết nối lại định kỳ (LinkedIn, 60 ngày một lần)." },
] as const;

export function NotifySection({ settings, onSaved }: SettingsData) {
  const { busy, msg, save } = useSave(onSaved);
  return (
    <section className={p.panel}>
      <p className={s.lead}>Email được gửi tới địa chỉ đăng nhập của chủ workspace.</p>
      {ITEMS.map((x) => (
        <label key={x.id} className={s.line}>
          <span><b>{x.label}</b><small>{x.hint}</small></span>
          <span className={p.switch}>
            <input type="checkbox" checked={settings.mail[x.id]} disabled={busy} onChange={(e) => void save({ mail: { ...settings.mail, [x.id]: e.target.checked } })} />
            <span className={p.track} aria-hidden />
          </span>
        </label>
      ))}
      {msg && <div className={`${p.notice} ${msg.tone === "ok" ? p.ok : p.err}`} role="status">{msg.text}</div>}
    </section>
  );
}
