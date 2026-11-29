import type { Metadata } from "next";
import { FigDashboard, FigLauncher, FigOverview, FigSample, FigShare, FigTemplate, FigUpload, FigYoutube } from "@/components/guide/GuideFigures";

export const metadata: Metadata = { title: "Hình hướng dẫn", robots: { index: false, follow: false } };

/** Trang dựng các hình hướng dẫn để chụp ảnh (scripts/shoot-guide.mjs). Công khai, không có dữ liệu thật của ai. */
export default function GuideFigures() {
  return (
    <main style={{ display: "grid", gap: 40, padding: 40, background: "#fff", width: "fit-content" }}>
      <FigOverview />
      <FigLauncher />
      <FigSample />
      <FigUpload />
      <FigTemplate />
      <FigDashboard id="fig-05a-dashboard-quang-cao" step="ỨNG DỤNG QUẢNG CÁO" title="Dashboard quảng cáo đa nền tảng" sub="Chi phí, CPA, ROAS, CTR theo nền tảng và chiến dịch, đổi bộ lọc là cả dashboard đổi theo." image="/img/guide/raw-quang-cao-da-nen-tang.webp" url="ad.cerno.cloud" filterLeft={400} legend={["Bộ lọc Thời gian, Nền tảng, Chiến dịch: áp cho mọi biểu đồ.", "Thẻ chỉ số kèm so sánh với kỳ trước (▲▼).", "Bấm vào một cột hoặc lát tròn để lọc chéo cả dashboard."]} />
      <FigDashboard id="fig-05b-dashboard-mang-xa-hoi" step="ỨNG DỤNG MẠNG XÃ HỘI" title="Dashboard kênh YouTube" sub="Lượt xem theo tháng, tỷ lệ tương tác và hiệu quả từng video." image="/img/guide/raw-youtube-kenh.webp" url="social.cerno.cloud" filterLeft={187} legend={["Bộ lọc Ngày đăng để xem một giai đoạn.", "Thẻ chỉ số: số video, tổng lượt xem, tỷ lệ tương tác.", "Bấm vào một cột hoặc điểm để lọc chéo cả dashboard."]} />
      <FigDashboard id="fig-05c-dashboard-website" step="ỨNG DỤNG WEBSITE VÀ SEO" title="Dashboard website (Google Analytics 4)" sub="Lượt truy cập, người dùng, tỷ lệ thoát và chuyển đổi theo nguồn truy cập." image="/img/guide/raw-website-ga4.webp" url="digital.cerno.cloud" filterLeft={300} legend={["Lọc theo Thời gian và Nguồn truy cập.", "Thẻ chỉ số có so sánh kỳ trước.", "Biểu đồ đường tách theo nguồn truy cập; bấm một lát tròn để lọc chéo."]} />
      <FigYoutube />
      <FigShare />
    </main>
  );
}
