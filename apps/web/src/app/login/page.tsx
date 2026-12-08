import Link from "next/link";
import { LangSwitch } from "@/components/i18n/LangSwitch";
import { safeNext } from "@/lib/auth/next";
import { LoginCard } from "./LoginCard";
import styles from "./login.module.css";

const ERRORS: Record<string, string> = {
  config: "Chưa cấu hình Supabase (thiếu NEXT_PUBLIC_SUPABASE_URL / ANON_KEY).",
  no_code: "Đăng nhập bị huỷ hoặc thiếu mã xác thực. Thử lại nhé.",
  exchange: "Không đăng nhập được. Thử lại nhé.",
  token_store: "Đăng nhập được nhưng chưa lưu được quyền Google (kiểm tra TOKEN_ENCRYPTION_KEY, SUPABASE_SERVICE_ROLE_KEY).",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; deleted?: string; next?: string }> }) {
  const { error, deleted, next } = await searchParams;
  return (
    <main className={styles.wrap}>
      <LangSwitch floating />
      <LoginCard
        next={safeNext(next) ?? undefined}
        top={
          <>
            {deleted && <p className={styles.notice} role="status">Đã xóa tài khoản và toàn bộ dữ liệu của bạn.</p>}
            {error && <p className={styles.error} role="alert">{ERRORS[error] ?? "Có lỗi xảy ra."}</p>}
          </>
        }
        footer={
          <>
            <p>
              Chúng tôi chỉ truy cập các file bạn chọn (quyền <code>drive.file</code>), không xem được phần còn lại của Drive.
            </p>
            <p>
              Bằng việc đăng nhập, bạn đồng ý với <Link href="/terms">Điều khoản sử dụng</Link> và{" "}
              <Link href="/privacy">Chính sách quyền riêng tư</Link>.
            </p>
          </>
        }
      />
      <Link href="/" className={styles.home}><span aria-hidden>←</span> Về trang chủ</Link>
    </main>
  );
}
