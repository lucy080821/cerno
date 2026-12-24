import type { Metadata } from "next";
import { headers } from "next/headers";
import { z } from "zod";
import { Brand } from "@/components/Brand";
import { LangSwitch } from "@/components/i18n/LangSwitch";
import { publicReview } from "@/lib/server/publish/reviews";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { ReviewView } from "./ReviewView";
import s from "./review.module.css";

export const dynamic = "force-dynamic";
// Mã trong địa chỉ là quyền xem: không cho lập chỉ mục, không gửi địa chỉ này sang trang khác.
export const metadata: Metadata = { title: "Duyệt bài đăng", description: "Xem trước và duyệt bài đăng.", robots: { index: false, follow: false }, referrer: "no-referrer", alternates: { canonical: null } };

const limiter = createRateLimiter(60, 60_000);

const CLOSED: Record<string, [string, string]> = {
  missing: ["Không tìm thấy bài cần duyệt", "Link có thể bị thiếu ký tự. Hãy mở lại đúng link bạn nhận được."],
  busy: ["Bạn mở trang hơi nhanh", "Đợi một phút rồi tải lại nhé."],
  stale: ["Bài này vừa được sửa", "Nội dung đã khác với bản gửi cho bạn. Hãy xin người gửi link mới."],
  expired: ["Link duyệt đã hết hạn", "Hãy xin người gửi link mới."],
  revoked: ["Link duyệt đã được thu hồi", "Hãy xin người gửi link mới nếu bạn vẫn cần duyệt bài."],
};

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const h = await headers();
  const busy = limiter(h.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown");
  const r = !busy && z.string().uuid().safeParse(id).success ? await publicReview(createAdminClient(), id) : null;
  const closed = CLOSED[busy ? "busy" : (r?.state ?? "missing")];
  return (
    <main className={s.page}>
      <header className={s.top}>
        <Brand size={22} />
        <LangSwitch />
      </header>
      {r && "posts" in r ? (
        <ReviewView id={id} review={r} />
      ) : (
        <div className={s.closed}>
          <h1>{closed![0]}</h1>
          <p>{closed![1]}</p>
        </div>
      )}
    </main>
  );
}
