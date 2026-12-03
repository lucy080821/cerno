import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { Brand } from "@/components/Brand";
import { VerticalGuide } from "@/components/guide/VerticalGuide";
import css from "@/components/guide/guide.module.css";
import { createClient } from "@/lib/supabase/server";
import { configuredRootDomain, verticalFromHost } from "@/lib/verticals/registry";

export const metadata: Metadata = {
  title: "Hướng dẫn sử dụng Cerno",
  description: "Từng bước dùng Cerno: chọn ứng dụng, tải file mẫu, tải dữ liệu, chọn mẫu dashboard, chia sẻ và đặt báo cáo.",
};

// Hình rộng 1120px nên trên điện thoại chữ trong hình rất nhỏ: chạm vào hình mở bản gốc để phóng to bằng hai ngón.
const IMG = (name: string, alt: string) => (
  <a href={`/img/guide/${name}.webp`} target="_blank" rel="noopener" aria-label={`${alt} (mở ảnh lớn)`} style={{ display: "block" }}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img className="fig" src={`/img/guide/${name}.webp`} alt={alt} loading="lazy" style={{ display: "block", width: "100%", height: "auto", borderRadius: 16, marginTop: 14, border: "1px solid rgba(20,22,43,.12)" }} />
  </a>
);

/**
 * Hướng dẫn sử dụng (công khai): các hình lấy từ /guide/figures qua scripts/shoot-guide.mjs. Chỉ tiếng Việt.
 * Ở subdomain của một ứng dụng (ecom., ad., social., digital.) hiện hướng dẫn RIÊNG của ứng dụng đó (lib/verticals/guide.ts); host gốc,
 * hoặc `?all=1`, hiện hướng dẫn chung. Đọc host nên trang chạy động (cũng tránh CDN giữ một bản cho mọi subdomain).
 */
export const dynamic = "force-dynamic";

export default async function GuidePage({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const { all } = await searchParams;
  const h = await headers();
  const host = h.get("x-forwarded-host")?.split(",")[0]?.trim() || h.get("host");
  const vertical = verticalFromHost(host, configuredRootDomain(), process.env.VERTICAL);
  if (vertical && !all) {
    let signedIn = false;
    try {
      signedIn = !!(await (await createClient()).auth.getUser()).data.user;
    } catch {
      /* chưa cấu hình Supabase: coi như chưa đăng nhập */
    }
    return <VerticalGuide id={vertical} signedIn={signedIn} />;
  }
  return (
    <main className={css.page}>
      <header style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <Link href="/"><Brand size={26} tone="strong" /></Link>
        <span style={{ flex: 1 }} />
        <Link href="/apps">Mở ứng dụng</Link>
      </header>
      <h1>Hướng dẫn sử dụng Cerno</h1>
      <p className="lead">Cerno biến file Excel/CSV hoặc kênh YouTube của bạn thành dashboard. Làm theo 5 bước dưới đây; mỗi ứng dụng (Bán hàng, Quảng cáo, Mạng xã hội, Website và SEO) dùng cách giống nhau.</p>
      <p className={css.tapHint}>Trên điện thoại, chạm vào ảnh để mở ảnh lớn rồi phóng to.</p>
      {IMG("00-tong-quan", "Tổng quan 5 bước dùng Cerno")}

      <section>
        <h2>Bước 1. Đăng nhập và chọn ứng dụng</h2>
        <p>Vào <b>cerno.cloud</b>, bấm Đăng nhập và dùng tài khoản Google. Bạn sẽ thấy bảng ứng dụng; bấm vào ô bạn cần. Mỗi ứng dụng có địa chỉ riêng (ecom.cerno.cloud, ad.cerno.cloud, social.cerno.cloud, digital.cerno.cloud) nhưng dùng chung tài khoản và dữ liệu, nên không phải đăng nhập lại. Nút lưới 9 chấm ở thanh trên của mọi trang mở lại bảng này.</p>
        {IMG("01-chon-ung-dung", "Bảng chọn ứng dụng")}
      </section>

      <section>
        <h2>Bước 2. Tải file Excel mẫu</h2>
        <p>Ở trang chủ của ứng dụng bạn chọn, mỗi mẫu dashboard có nút <b>File Excel mẫu</b> (và CSV). File có sheet <b>Dữ liệu</b> với đúng tên cột và vài dòng ví dụ, cùng sheet <b>Hướng dẫn</b> giải thích từng cột. Thay dòng ví dụ bằng số liệu của bạn, giữ nguyên dòng tiêu đề.</p>
        {IMG("02-file-mau", "Tải file Excel mẫu và điền dữ liệu")}
        <p>Không muốn dùng file mẫu? Xuất báo cáo từ Meta, Google, TikTok, Shopee Ads, Google Analytics 4, Search Console... rồi tải thẳng lên; Cerno nhận nhiều tên cột thường gặp (ví dụ “Amount spent”, “Số tiền đã chi tiêu”, “Clicks”).</p>
      </section>

      <section>
        <h2>Bước 3. Tải dữ liệu lên</h2>
        <p>Vào <b>Nguồn dữ liệu</b>, bấm <b>Tải file dữ liệu</b> ở thẻ “File CSV/Excel bất kỳ”. Cerno đọc file, nhận diện kiểu cột (Ngày, Số, Chữ) và cho bạn xem trước. Chưa có gì được lưu cho tới khi bạn bấm <b>Lưu dữ liệu</b>. File tối đa 10 MB; bảng có dòng tiêu đề ở đầu (dòng báo cáo phía trên được bỏ qua).</p>
        {IMG("03-tai-du-lieu", "Tải file dữ liệu và xem trước kiểu cột")}
        <p>Có dữ liệu mới? Ở danh sách nguồn, bấm <b>Thay bằng file mới</b>: toàn bộ dòng cũ được thay, các dashboard đang dùng nguồn này tự cập nhật.</p>
      </section>

      <section>
        <h2>Bước 4. Chọn mẫu dashboard</h2>
        <p>Vào <b>Mẫu dashboard</b> (hoặc bấm <b>Dùng mẫu này</b> ở trang chủ ứng dụng), chọn mẫu và nguồn vừa tải. Nếu dùng file mẫu, mọi cột tự khớp. Nếu file của bạn đặt tên cột khác, Cerno đoán trước, bạn sửa bằng danh sách chọn.</p>
        {IMG("04-chon-mau", "Ghép cột và tạo dashboard từ mẫu")}
      </section>

      <section>
        <h2>Bước 5. Xem, lọc, chia sẻ và đặt báo cáo</h2>
        <p>Dashboard mở ra trong editor: bạn kéo thả, đổi biểu đồ, thêm bộ lọc, hoặc hỏi AI ở tab AI. Ở chế độ xem, bấm vào một cột hay lát tròn để lọc cả dashboard.</p>
        {IMG("05a-dashboard-quang-cao", "Dashboard quảng cáo đa nền tảng")}
        {IMG("05b-dashboard-mang-xa-hoi", "Dashboard kênh YouTube")}
        {IMG("05c-dashboard-website", "Dashboard website Google Analytics 4")}
        {IMG("07-chia-se-bao-cao", "Chia sẻ, báo cáo định kỳ và cảnh báo")}
      </section>

      <section>
        <h2>Riêng ứng dụng Mạng xã hội: kết nối YouTube Analytics</h2>
        <p>Không cần file: ở Nguồn dữ liệu bấm <b>Kết nối YouTube Analytics</b>, đăng nhập Google (chỉ đọc) và chọn kênh của bạn. Cerno lấy số liệu riêng của chủ kênh (thời gian xem, người đăng ký mới và mất, nguồn truy cập, từng video) và tự cập nhật mỗi ngày. Nếu không muốn đăng nhập, hãy xuất bảng video từ YouTube Studio và tải file lên như với các nền tảng khác.</p>
      </section>

      <section className="faq">
        <h2>Hỏi nhanh</h2>
        <b>File của tôi có cột lạ, không khớp mẫu?</b>
        <p>Ở bước chọn mẫu, mỗi vai có danh sách chọn cột. Cột không bắt buộc có thể bỏ trống: Cerno chỉ hiện các biểu đồ có đủ dữ liệu.</p>
        <b>Bảng có nhiều nền tảng (Meta, Google, TikTok)?</b>
        <p>Thêm một cột <b>Nền tảng</b> vào file rồi dán các báo cáo nối tiếp nhau. Các biểu đồ so sánh theo nền tảng sẽ xuất hiện.</p>
        <b>Số liệu bị sai kiểu (số thành chữ, ngày sai)?</b>
        <p>Kiểm tra bước xem trước khi tải: số viết 1.234,5 hoặc 1234.5 đều được; ngày viết 2026-03-05 hoặc 05/03/2026. Cột lẫn chữ giữa các số sẽ bị coi là chữ.</p>
        <b>Dữ liệu của tôi có an toàn không?</b>
        <p>File gốc không được lưu, chỉ các dòng và cột bạn nhập. Chi tiết ở <Link href="/privacy">Chính sách quyền riêng tư</Link>.</p>
      </section>
    </main>
  );
}
