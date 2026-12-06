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

/**
 * Một dòng so sánh. `true`/`false` = có/không (vẽ dấu ✓ hoặc gạch), chuỗi = hạn mức cụ thể.
 * `soon` = quyền lợi gói Trả phí đã định nhưng CHƯA được áp dụng trong code (xem PLANNED_PAID).
 */
type Cell = string | boolean;
type Row = { label: string; hint?: string; free: Cell; paid: Cell; soon?: boolean };
type Group = { title: string; rows: Row[] };

function CellValue({ v }: { v: Cell }) {
  if (v === true) return <span className={u.yes} aria-label="Có">✓</span>;
  if (v === false) return <span className={u.no} aria-label="Không">—</span>;
  return <>{v}</>;
}

export default function UpgradePage() {
  const f = PLAN_LIMITS.free;
  const p = PLAN_LIMITS.paid;
  const mail = site.legal.contactEmail;
  const mailOk = !mail.startsWith("[");
  const mailto = `mailto:${mail}?subject=${encodeURIComponent("Nâng cấp gói Trả phí")}`;
  const price = num(PLAN_PRICE.paidMonthlyVnd);

  const groups: Group[] = [
    {
      title: "Lãi từng đơn",
      rows: [
        { label: "Lãi thật từng đơn, sản phẩm, kênh bán", free: true, paid: true },
        { label: "Việc cần làm, hoàn và hủy, chi phí", free: true, paid: true },
        { label: "Thử thay đổi giá bán, giá vốn, quảng cáo", free: true, paid: true },
        { label: "Kịch bản định giá được lưu", free: `${f.savedScenarios} kịch bản`, paid: `${p.savedScenarios} kịch bản` },
        { label: "Tiền đang rò rỉ", hint: "Gom các khoản mất tiền theo nguyên nhân và sản phẩm", free: f.leakDetection, paid: p.leakDetection },
        { label: "Giá bán để đạt biên lãi mong muốn", hint: "Tính giá bán cho từng sản phẩm theo biên lãi mục tiêu", free: f.smartPricing, paid: p.smartPricing },
        { label: "So sánh lãi từng sản phẩm với kỳ trước", hint: "Sản phẩm nào đang tăng, giảm lãi và vì sao", free: f.profitCompare, paid: p.profitCompare },
      ],
    },
    {
      title: "AI",
      rows: [
        { label: "Hỏi AI bằng mô hình miễn phí", free: true, paid: true },
        { label: "Claude (AI nâng cao)", hint: "Trả lời sâu hơn, tự tra số liệu nhiều bước", free: f.claude, paid: p.claude },
        { label: "Lượt Claude mỗi người", free: false, paid: `${p.claudeDaily} lượt mỗi ngày, ${num(p.claudeMonthly)} lượt mỗi tháng` },
        { label: "AI viết phân tích trong báo cáo", free: f.aiReports, paid: "Có, theo yêu cầu riêng của từng người nhận" },
        { label: "Tạo cảnh báo bằng AI", free: `${f.aiAlertParsePerMonth} lần mỗi tháng`, paid: "Không giới hạn" },
      ],
    },
    {
      title: "Báo cáo và cảnh báo",
      rows: [
        { label: "Người nhận báo cáo mỗi dashboard", free: `${f.reportSubscriptions} người`, paid: `${p.reportSubscriptions} người` },
        { label: "Tần suất báo cáo", free: f.reportFrequencies.map((x) => FREQ[x]).join(", "), paid: p.reportFrequencies.map((x) => FREQ[x]).join(", ") },
        { label: "Cảnh báo mỗi dashboard", free: `${f.alertRules} cảnh báo`, paid: `${p.alertRules} cảnh báo` },
        { label: "Loại cảnh báo", free: "Vượt ngưỡng, thay đổi so với kỳ trước", paid: "Cả 5 loại: thêm bất thường, không có dữ liệu mới, theo từng nhóm" },
        { label: "Gửi qua Telegram", free: `${f.telegramReports} báo cáo và ${f.telegramAlertRules} cảnh báo`, paid: "Không giới hạn trong hạn mức gói" },
        { label: "Email gửi đi mỗi ngày", free: `${f.mailsPerDay} email`, paid: `${p.mailsPerDay} email` },
      ],
    },
    {
      title: "Dữ liệu và dashboard",
      rows: [
        { label: "Nguồn dữ liệu", free: `${MAX_SOURCES_PER_WORKSPACE} nguồn`, paid: `${p.maxSources} nguồn` },
        { label: "Dashboard", free: `${MAX_DASHBOARDS_PER_WORKSPACE} dashboard`, paid: `${PLANNED_PAID.dashboards} dashboard`, soon: true },
        { label: "Tổng số dòng dữ liệu", free: `${num(MAX_ROWS_PER_WORKSPACE)} dòng`, paid: `${num(PLANNED_PAID.rows)} dòng`, soon: true },
        { label: "Chia sẻ link, mời theo email, nhúng iframe", free: true, paid: true },
        { label: "Lịch sử phiên bản dashboard", free: `${REVISIONS_FREE.auto} bản tự động, ${REVISIONS_FREE.named} mốc đặt tên`, paid: `${PLANNED_PAID.autoRevisions} bản tự động, ${PLANNED_PAID.namedRevisions} mốc đặt tên`, soon: true },
      ],
    },
    {
      title: "Hỗ trợ",
      rows: [{ label: "Hỗ trợ qua email", free: "Theo thứ tự đến", paid: "Ưu tiên", soon: true }],
    },
  ];

  const freeHas = [
    "Lãi thật từng đơn Shopee, TikTok Shop, Facebook",
    "Việc cần làm, hoàn và hủy, thử thay đổi giá",
    "Dashboard kéo-thả tự do từ Google Sheets, file Excel/CSV",
    "Chia sẻ link xem, mời theo email, nhúng iframe",
    "Báo cáo email hằng tuần và 2 cảnh báo cơ bản",
    "Hỏi AI bằng mô hình miễn phí",
  ];
  const paidHas = [
    "Mọi thứ của gói Miễn phí",
    "Tiền đang rò rỉ: thấy ngay tiền mất ở đâu",
    "Giá bán để đạt biên lãi mong muốn, so sánh lãi sản phẩm với kỳ trước",
    `Claude (AI nâng cao): ${p.claudeDaily} lượt mỗi ngày, AI viết phân tích trong báo cáo`,
    `Báo cáo hằng ngày, hằng tuần, hằng tháng cho tối đa ${p.reportSubscriptions} người nhận`,
    `Đủ 5 loại cảnh báo, tối đa ${p.alertRules} cảnh báo mỗi dashboard, ${p.maxSources} nguồn dữ liệu`,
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
                    <th scope="row">
                      {r.label}
                      {r.hint && <span className={u.hint}>{r.hint}</span>}
                    </th>
                    <td><CellValue v={r.free} /></td>
                    <td className={u.paid}>
                      <CellValue v={r.paid} />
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
          Thanh toán bằng chuyển khoản ngân hàng qua mã QR (PayOS), trả trước từng tháng. Gói được nâng ngay sau khi chuyển khoản
          thành công. Cerno không tự trừ tiền: gần hết hạn bạn nhận email nhắc gia hạn, không gia hạn thì cửa hàng tự về gói Miễn
          phí và dữ liệu vẫn được giữ nguyên. Giá đã gồm mọi tính năng nêu trên, không phí ẩn.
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
