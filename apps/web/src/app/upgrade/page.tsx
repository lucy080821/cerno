import type { Metadata } from "next";
import Link from "next/link";
import { Brand } from "@/components/Brand";
import { LangSwitch } from "@/components/i18n/LangSwitch";
import legal from "@/components/legal/legal.module.css";
import u from "@/components/upgrade/upgrade.module.css";
import {
  MAX_DASHBOARDS_PER_WORKSPACE,
  MAX_ROWS_PER_WORKSPACE,
  MAX_SOURCES_PER_WORKSPACE,
  PLAN_LIMITS,
  PLAN_PRICE,
  PLANNED_PAID,
  REVISIONS_FREE,
} from "@/lib/limits";
import { site } from "@/lib/site";
import { CheckoutButton } from "@/components/upgrade/CheckoutButton";

// Không build tĩnh: nếu không, CDN của Hostinger giữ HTML cũ (nút liên hệ) rất lâu sau khi deploy.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `Gói Miễn phí và Trả phí | ${site.name}`,
  description: `So sánh gói Miễn phí và Trả phí của ${site.name}: ${PLAN_PRICE.paidMonthlyVnd.toLocaleString("vi-VN")}đ mỗi tháng cho mỗi cửa hàng, không tính theo số người dùng.`,
};

const FREQ: Record<string, string> = { daily: "Hằng ngày", weekly: "Hằng tuần", monthly: "Hằng tháng" };
const num = (n: number) => n.toLocaleString("vi-VN");

/** Một dòng so sánh. `soon` = quyền lợi gói Trả phí đã định nhưng CHƯA được áp dụng trong code (xem PLANNED_PAID). */
type Row = { label: string; free: string; paid: string; soon?: boolean };
type Group = { title: string; rows: Row[] };

export default function UpgradePage() {
  const f = PLAN_LIMITS.free;
  const p = PLAN_LIMITS.paid;
  const mail = site.legal.contactEmail;
  const mailOk = !mail.startsWith("[");
  const mailto = `mailto:${mail}?subject=${encodeURIComponent("Nâng cấp gói Trả phí")}`;
  const price = num(PLAN_PRICE.paidMonthlyVnd);

  const groups: Group[] = [
    {
      title: "Báo cáo và cảnh báo",
      rows: [
        { label: "Người nhận báo cáo mỗi dashboard", free: `${f.reportSubscriptions} người`, paid: `${p.reportSubscriptions} người` },
        { label: "Tần suất báo cáo", free: f.reportFrequencies.map((x) => FREQ[x]).join(", "), paid: p.reportFrequencies.map((x) => FREQ[x]).join(", ") },
        { label: "Phân tích do AI viết trong báo cáo", free: "Không (chỉ bảng số và biểu đồ)", paid: "Có, theo yêu cầu riêng của từng người nhận" },
        { label: "Cảnh báo mỗi dashboard", free: `${f.alertRules} cảnh báo`, paid: `${p.alertRules} cảnh báo` },
        { label: "Loại cảnh báo", free: "Vượt ngưỡng, thay đổi so với kỳ trước", paid: "Cả 5 loại: thêm bất thường, không có dữ liệu mới, theo từng nhóm" },
        { label: "Tạo cảnh báo bằng AI", free: `${f.aiAlertParsePerMonth} lần mỗi tháng`, paid: "Không giới hạn" },
        { label: "Nơi nhận báo cáo và cảnh báo", free: `Email; Telegram cho ${f.telegramReports} báo cáo và ${f.telegramAlertRules} cảnh báo`, paid: "Email và Telegram, không giới hạn số luật trong hạn mức gói" },
        { label: "Email gửi đi mỗi ngày", free: `${f.mailsPerDay} email`, paid: `${p.mailsPerDay} email` },
      ],
    },
    {
      title: "Hỏi AI (Claude)",
      rows: [
        { label: "Claude (AI nâng cao)", free: "Không có", paid: "Có" },
        { label: "Lượt Claude mỗi ngày", free: "Không có", paid: `${p.claudeDaily} lượt` },
        { label: "Lượt Claude mỗi tháng", free: "Không có", paid: `${p.claudeMonthly} lượt` },
      ],
    },
    {
      title: "Dữ liệu và dashboard",
      rows: [
        { label: "Dashboard", free: `${MAX_DASHBOARDS_PER_WORKSPACE} dashboard`, paid: `${PLANNED_PAID.dashboards} dashboard`, soon: true },
        { label: "Nguồn dữ liệu", free: `${MAX_SOURCES_PER_WORKSPACE} nguồn`, paid: `${PLAN_LIMITS.paid.maxSources} nguồn` },
        { label: "Tổng số dòng dữ liệu", free: `${num(MAX_ROWS_PER_WORKSPACE)} dòng`, paid: `${num(PLANNED_PAID.rows)} dòng`, soon: true },
        { label: "Chia sẻ và nhúng dashboard", free: "Đủ dùng", paid: "Không giới hạn", soon: true },
        { label: "Lịch sử phiên bản dashboard", free: `${REVISIONS_FREE.auto} bản tự động, ${REVISIONS_FREE.named} mốc đặt tên`, paid: `${PLANNED_PAID.autoRevisions} bản tự động, ${PLANNED_PAID.namedRevisions} mốc đặt tên`, soon: true },
      ],
    },
    {
      title: "Hỗ trợ",
      rows: [{ label: "Hỗ trợ qua email", free: "Theo thứ tự đến", paid: "Ưu tiên", soon: true }],
    },
  ];

  const freeHas = [
    "Dashboard kéo-thả tự do từ Google Sheets, file Excel/CSV, YouTube",
    "Lãi từng đơn Shopee, TikTok Shop, Facebook và việc cần làm",
    "12+ loại biểu đồ, bộ lọc, lọc chéo, dự báo, nhiều trang",
    "Chia sẻ link xem, mời theo email, nhúng iframe",
    "Báo cáo email hằng tuần và 2 cảnh báo cơ bản",
    "Hỏi AI trên dữ liệu của bạn",
  ];
  const paidHas = [
    "Mọi thứ của gói Miễn phí",
    "Báo cáo hằng ngày, hằng tuần, hằng tháng cho tối đa 20 người nhận",
    "AI viết phân tích riêng cho từng người nhận",
    "Đủ 5 loại cảnh báo, tối đa 30 cảnh báo mỗi dashboard",
    "Hạn mức Hỏi AI, nguồn dữ liệu và dashboard cao hơn (sắp áp dụng)",
    "Lịch sử phiên bản dài hơn và hỗ trợ ưu tiên (sắp áp dụng)",
  ];

  return (
    <div className={legal.page}>
      <header className={legal.top}>
        <Link href="/" className={legal.brand}><Brand size={24} /></Link>
        <LangSwitch />
      </header>
      <main className={`${legal.article} ${u.wide}`}>
        <div className={u.hero}>
          <h1>Gói Miễn phí và Trả phí</h1>
          <p>
            <strong>Hãy dùng thử gói Miễn phí trước.</strong> Gói này đã đủ để tạo dashboard, xem lãi từng đơn và nhận báo cáo hằng
            tuần qua email. Khi cần thêm, gói Trả phí có một giá cố định cho cả cửa hàng, không tính theo số người dùng.
          </p>
        </div>

        <div className={u.plans}>
          <section className={u.plan} aria-label="Gói Miễn phí">
            <h2>Miễn phí</h2>
            <p className={u.price}>0 đồng</p>
            <p className={u.per}>Dùng thử, không cần thẻ</p>
            <ul>{freeHas.map((t) => <li key={t}>{t}</li>)}</ul>
            <Link className={u.ghost} href="/dashboards">Bắt đầu miễn phí</Link>
          </section>
          <section className={`${u.plan} ${u.planPaid}`} aria-label="Gói Trả phí">
            <span className={u.ribbon}>Dành cho người bán đã bán đều</span>
            <h2>Trả phí</h2>
            <p className={u.price}>{`${price} đồng`}<span> / tháng</span></p>
            <p className={u.per}>Một giá cố định cho mỗi cửa hàng (workspace)</p>
            <ul>{paidHas.map((t) => <li key={t}>{t}</li>)}</ul>
            {mailOk ? (
              <CheckoutButton fallbackHref={mailto} priceText={`${price}đ`} />
            ) : (
              <span className={`${u.btn} ${u.big}`}>Chưa cấu hình email liên hệ</span>
            )}
          </section>
        </div>

        <h2 className={u.cmpTitle}>So sánh chi tiết</h2>
        <div className={u.tableWrap}>
          <table className={u.table}>
            <thead>
              <tr>
                <th scope="col">Tính năng</th>
                <th scope="col">Miễn phí</th>
                <th scope="col" className={u.paid}>Trả phí</th>
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody key={g.title}>
                <tr className={u.groupRow}>
                  <th colSpan={3} scope="colgroup">{g.title}</th>
                </tr>
                {g.rows.map((r) => (
                  <tr key={r.label}>
                    <th scope="row">{r.label}</th>
                    <td>{r.free}</td>
                    <td className={u.paid}>
                      {r.paid}
                      {r.soon && <span className={u.soon}>Sắp áp dụng</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
        <p className={u.fine}>
          Mục có nhãn “Sắp áp dụng” là quyền lợi đã định cho gói Trả phí nhưng hiện chưa được tách riêng: tạm thời mọi cửa hàng đều
          dùng chung hạn mức của gói Miễn phí cho các mục này.
        </p>

        <h2 className={u.cmpTitle}>Thanh toán</h2>
        <p className={u.fine}>
          Chúng tôi đang làm thanh toán trực tuyến tự động (chuyển khoản, ví điện tử, thẻ). Trong lúc chờ, chúng tôi nâng cấp
          tài khoản thủ công sau khi bạn liên hệ. Hãy gửi kèm email bạn dùng để đăng nhập để chúng tôi nâng cấp đúng tài khoản. Giá
          đã gồm mọi tính năng nêu trên, không phí ẩn.
        </p>

        <div className={u.cta}>
          {mailOk ? (
            <CheckoutButton fallbackHref={mailto} priceText={`${price}đ`} />
          ) : (
            <span className={`${u.btn} ${u.big}`}>Chưa cấu hình email liên hệ</span>
          )}
          <Link className={u.ghost} href="/dashboards">Tiếp tục dùng thử miễn phí</Link>
        </div>
        {mailOk && <p className={u.fine}>Email liên hệ: {mail}</p>}
      </main>
    </div>
  );
}
