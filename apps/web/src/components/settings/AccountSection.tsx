"use client";

import Link from "next/link";
import { DeleteAccount } from "@/app/(app)/account/DeleteAccount";
import a from "@/app/(app)/account/account.module.css";

export function AccountSection({ name, email, google }: { name: string; email: string; google: boolean }) {
  return (
    <>
      <section className={a.card}>
        <div className={a.row}><span>Tên</span><strong data-i18n-skip>{name || "—"}</strong></div>
        <div className={a.row}><span>Email</span><strong data-i18n-skip>{email}</strong></div>
        <div className={a.row}><span>Đăng nhập bằng</span><strong>{google ? "Google" : "Mã gửi qua email"}</strong></div>
      </section>
      <section className={a.danger} aria-labelledby="xoa-tk">
        <h2 id="xoa-tk">Xóa tài khoản</h2>
        <p>Thao tác này <strong>không thể khôi phục</strong>. Chúng tôi sẽ xóa ngay:</p>
        <ul>
          <li>mọi video và ảnh trong thư viện của workspace bạn làm chủ;</li>
          <li>bài nháp, lịch đăng, hồ sơ thương hiệu và mọi cài đặt;</li>
          <li>các kết nối tài khoản mạng xã hội và API key đã lưu;</li>
          <li>tài khoản đăng nhập của bạn.</li>
        </ul>
        <p><strong>Bài đã đăng trên các nền tảng không bị gỡ.</strong> Bài đã hẹn sẵn trên YouTube hoặc Facebook vẫn có thể tự đăng: hãy huỷ chúng trước.</p>
        <DeleteAccount email={email} />
      </section>
      <p className={a.fine}>
        Xem thêm <Link href="/privacy">Chính sách quyền riêng tư</Link> và <Link href="/terms">Điều khoản sử dụng</Link>.
      </p>
    </>
  );
}
