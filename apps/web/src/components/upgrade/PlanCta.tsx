import { PLAN_LIMITS } from "@/lib/limits";
import s from "./planCta.module.css";

/**
 * Nội dung hộp thoại "đã chạm giới hạn của gói": lời giới hạn + ba thẻ minh hoạ những gì gói Trả phí mở thêm.
 * Số liệu lấy từ PLAN_LIMITS nên không lệch với bảng giá.
 */
export function PlanCta({ message }: { message: string }) {
  const paid = PLAN_LIMITS.paid;
  return (
    <div className={s.wrap}>
      <p className={s.msg}>{message}</p>

      <div className={s.divider}><span>Có trong gói Trả phí</span></div>

      <div className={s.cards}>
        <figure className={s.card}>
          <div className={s.art} aria-hidden>
            <svg viewBox="0 0 96 64">
              <rect x="10" y="12" width="76" height="40" rx="8" fill="#fff" stroke="#e1e3ef" />
              <path d="M10 22l38 17 38-17" fill="none" stroke="#6d5efc" strokeWidth="2.4" strokeLinejoin="round" />
              <circle cx="80" cy="14" r="9" fill="#19c3b1" />
              <path d="M76 14l3 3 5-6" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <figcaption>{`Báo cáo hằng ngày, tuần, tháng cho ${paid.reportSubscriptions} người nhận`}</figcaption>
        </figure>

        <figure className={s.card}>
          <div className={s.art} aria-hidden>
            <svg viewBox="0 0 96 64">
              <rect x="10" y="10" width="76" height="44" rx="8" fill="#fff" stroke="#e1e3ef" />
              <rect x="20" y="22" width="34" height="5" rx="2.5" fill="#d9dcec" />
              <rect x="20" y="32" width="48" height="5" rx="2.5" fill="#d9dcec" />
              <rect x="20" y="42" width="26" height="5" rx="2.5" fill="#d9dcec" />
              <path d="M74 8l2.4 5.6L82 16l-5.6 2.4L74 24l-2.4-5.6L66 16l5.6-2.4z" fill="#6d5efc" />
            </svg>
          </div>
          <figcaption>AI viết phân tích lãi riêng cho từng người nhận</figcaption>
        </figure>

        <figure className={s.card}>
          <div className={s.art} aria-hidden>
            <svg viewBox="0 0 96 64">
              <path d="M48 10c-10 0-16 8-16 18v9l-6 8h44l-6-8v-9c0-10-6-18-16-18z" fill="#fff" stroke="#e1e3ef" strokeWidth="1.5" />
              <path d="M42 50a6 6 0 0012 0" fill="none" stroke="#14162b" strokeWidth="2.4" strokeLinecap="round" />
              <circle cx="68" cy="16" r="7" fill="#ef4444" />
              <rect x="66.6" y="11.5" width="2.8" height="6" rx="1.4" fill="#fff" />
              <circle cx="68" cy="19.6" r="1.5" fill="#fff" />
            </svg>
          </div>
          <figcaption>{`Đủ 5 loại cảnh báo, tối đa ${paid.alertRules} cảnh báo`}</figcaption>
        </figure>
      </div>

      <p className={s.foot}>Bạn cứ dùng thử gói Miễn phí trước; khi thấy thật sự cần thêm thì hãy nâng cấp.</p>
    </div>
  );
}
