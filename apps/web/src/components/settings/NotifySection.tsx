"use client";

import { GAP_DAYS, MAIL_HOURS, type MailKind, type MailPrefs } from "@/lib/publish/media-settings";
import { to12h } from "@/lib/publish/schedule-cal";
import type { SettingsData } from "./SettingsView";
import { useSave } from "./use-save";
import p from "@/components/publish/publish.module.css";
import s from "./settings.module.css";

const GROUPS: { title: string; items: { id: MailKind; label: string; hint: string }[] }[] = [
  {
    title: "Cần xử lý ngay",
    items: [
      { id: "failed", label: "Bài đăng bị lỗi", hint: "Khi một bài lỗi hẳn và Cerno không tự thử lại nữa, kèm lý do. Nhiều bài lỗi cùng lúc gộp vào một email." },
      { id: "stuck", label: "Bài quá giờ chưa đăng", hint: "Khi một bài đã quá giờ hẹn hơn 1 tiếng mà vẫn chưa đăng xong." },
      { id: "revoked", label: "Tài khoản bị mất kết nối", hint: "Khi Cerno không còn quyền đăng, ví dụ bạn đổi mật khẩu hoặc gỡ quyền trên nền tảng." },
      { id: "expiring", label: "Kết nối sắp hết hạn", hint: "Báo trước 7 ngày với nền tảng phải kết nối lại định kỳ (LinkedIn, 60 ngày một lần)." },
      { id: "storage", label: "Thư viện sắp đầy", hint: "Khi dùng tới 80% và 95% dung lượng của gói, mỗi mức tối đa một email mỗi tháng." },
    ],
  },
  {
    title: "Hoạt động đăng bài",
    items: [
      { id: "published", label: "Đăng thành công", hint: "Kèm link bài. Các bài lên cùng lúc gộp vào một email." },
      { id: "notice", label: "Đăng xong nhưng có lưu ý", hint: "Ví dụ nền tảng để video ở chế độ riêng tư hoặc không đặt được ảnh bìa. Đã bật “Đăng thành công” thì lưu ý nằm luôn trong email đó." },
    ],
  },
  {
    title: "Nhắc và tổng kết",
    items: [
      { id: "daily", label: "Lịch đăng hôm nay", hint: "Mỗi ngày một email liệt kê các bài sẽ lên trong ngày. Ngày không có bài thì không gửi." },
      { id: "gap", label: "Nhắc khi lịch trống", hint: "Khi không có bài nào được hẹn trong những ngày tới. Mỗi đợt trống chỉ nhắc một lần." },
      { id: "weekly", label: "Tổng kết tuần", hint: "Số bài đã đăng, bài lỗi, lượt xem, bài nổi bật và số bài đã hẹn cho tuần tới." },
    ],
  },
];
const WEEKDAYS = ["Chủ nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"];

export function NotifySection({ settings, onSaved }: SettingsData) {
  const { busy, msg, save } = useSave(onSaved);
  const mail = settings.mail;
  const set = (v: Partial<MailPrefs>) => void save({ mail: { ...mail, ...v } });
  const pick = (id: "hour" | "weekday" | "gapDays", label: string, options: { value: number; text: string }[]) => (
    <select className={`${p.select} ${s.pick}`} aria-label={label} value={mail[id]} disabled={busy} onChange={(e) => set({ [id]: Number(e.target.value) })}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.text}</option>)}
    </select>
  );
  return (
    <>
      <p className={s.lead}>Email được gửi tới địa chỉ đăng nhập của chủ workspace.</p>
      {GROUPS.map((g, i) => (
        <section key={g.title} className={p.panel} aria-labelledby={`mail-g${i}`}>
          <h2 id={`mail-g${i}`} className={s.group}>{g.title}</h2>
          {g.items.map((x) => (
            <div key={x.id} className={s.line}>
              <label htmlFor={`mail-${x.id}`}><b>{x.label}</b><small>{x.hint}</small></label>
              <div className={s.ctl}>
                {x.id === "gap" && mail.gap && pick("gapDays", "Số ngày trống thì nhắc", GAP_DAYS.map((d) => ({ value: d, text: `${d} ngày tới` })))}
                {x.id === "weekly" && mail.weekly && pick("weekday", "Ngày gửi tổng kết", [1, 2, 3, 4, 5, 6, 0].map((d) => ({ value: d, text: WEEKDAYS[d]! })))}
                <label className={p.switch}>
                  <input id={`mail-${x.id}`} type="checkbox" checked={mail[x.id]} disabled={busy} onChange={(e) => set({ [x.id]: e.target.checked })} />
                  <span className={p.track} aria-hidden />
                </label>
              </div>
            </div>
          ))}
          {i === 2 && (mail.daily || mail.gap || mail.weekly) && (
            <div className={s.line}>
              <div><b>Giờ gửi</b><small>Giờ Việt Nam, dùng cho các email nhắc và tổng kết đang bật.</small></div>
              {pick("hour", "Giờ gửi", MAIL_HOURS.map((h) => ({ value: h, text: to12h(`${String(h).padStart(2, "0")}:00`) })))}
            </div>
          )}
        </section>
      ))}
      {msg && <div className={`${s.saved} ${p.notice} ${msg.tone === "ok" ? p.ok : p.err}`} role="status">{msg.text}</div>}
    </>
  );
}
