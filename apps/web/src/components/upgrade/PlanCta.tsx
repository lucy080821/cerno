import { PLAN_LIMITS } from "@/lib/limits";
import { formatBytes } from "@/lib/plan";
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
              <path d="M48 32L22 18M48 32l26-14M48 32L30 50M48 32l36 18" stroke="#d9dcec" strokeWidth="2" fill="none" />
              <circle cx="48" cy="32" r="10" fill="#2563eb" />
              <circle cx="22" cy="18" r="7" fill="#fff" stroke="#e1e3ef" strokeWidth="1.5" />
              <circle cx="74" cy="18" r="7" fill="#fff" stroke="#e1e3ef" strokeWidth="1.5" />
              <circle cx="30" cy="50" r="7" fill="#fff" stroke="#e1e3ef" strokeWidth="1.5" />
              <circle cx="82" cy="50" r="7" fill="#19c3b1" />
            </svg>
          </div>
          <figcaption>{`Quản lý tới ${paid.maxChannels} kênh, mỗi kênh đủ các nền tảng`}</figcaption>
        </figure>

        <figure className={s.card}>
          <div className={s.art} aria-hidden>
            <svg viewBox="0 0 96 64">
              <rect x="14" y="14" width="68" height="12" rx="6" fill="#fff" stroke="#e1e3ef" />
              <rect x="14" y="30" width="68" height="12" rx="6" fill="#fff" stroke="#e1e3ef" />
              <rect x="14" y="46" width="68" height="12" rx="6" fill="#fff" stroke="#e1e3ef" />
              <rect x="14" y="14" width="46" height="12" rx="6" fill="#2563eb" />
              <rect x="14" y="30" width="30" height="12" rx="6" fill="#19c3b1" />
              <rect x="14" y="46" width="18" height="12" rx="6" fill="#d9dcec" />
            </svg>
          </div>
          <figcaption>{`Thư viện ${formatBytes(paid.storageBytes)} cho video và ảnh`}</figcaption>
        </figure>
      </div>

      <p className={s.foot}>Bạn cứ dùng thử gói Miễn phí trước; khi thấy thật sự cần thêm thì hãy nâng cấp.</p>
    </div>
  );
}
