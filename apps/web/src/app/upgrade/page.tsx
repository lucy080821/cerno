import type { Metadata } from "next";
import Link from "next/link";
import { Brand } from "@/components/Brand";
import { LangSwitch } from "@/components/i18n/LangSwitch";
import legal from "@/components/legal/legal.module.css";
import { AutoRenew } from "@/components/upgrade/AutoRenew";
import { CheckoutButton } from "@/components/upgrade/CheckoutButton";
import u from "@/components/upgrade/upgrade.module.css";
import { MAX_IMAGE_BYTES, MAX_SOCIAL_IMAGES, MAX_SOCIAL_VIDEOS, MAX_VIDEO_BYTES, PLAN_LIMITS, PLAN_PRICE } from "@/lib/limits";
import { SUB_LANGS } from "@/lib/publish/subtitles";
import { formatBytes } from "@/lib/plan";
import { site } from "@/lib/site";

// Không build tĩnh: nếu không, CDN của Hostinger giữ HTML cũ rất lâu sau khi deploy.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `Gói Miễn phí và Trả phí | ${site.name}`,
  description: `So sánh gói Miễn phí và Trả phí của ${site.name}: số kênh và dung lượng thư viện media.`,
};

const SUB_LANG_COUNT = Object.keys(SUB_LANGS).length;
const money = (n: number) => `${n.toLocaleString("vi-VN")} đồng`;

/**
 * Một dòng so sánh. `true`/`false` = có/không (vẽ dấu ✓ hoặc gạch), chuỗi = hạn mức cụ thể.
 * Chỉ hai thứ thật sự khác nhau giữa các gói: số kênh và dung lượng (nguồn: PLAN_LIMITS).
 */
type Cell = string | boolean;
type Row = { label: string; hint?: string; free: Cell; paid: Cell };
type Group = { title: string; rows: Row[] };

function CellValue({ v }: { v: Cell }) {
  if (v === true) return <span className={u.yes} aria-label="Có">✓</span>;
  if (v === false) return <span className={u.no} aria-label="Không">—</span>;
  return <>{v}</>;
}

export default function UpgradePage() {
  const f = PLAN_LIMITS.free;
  const p = PLAN_LIMITS.paid;
  const price = money(PLAN_PRICE.paidMonthlyVnd);
  const contact = `mailto:${site.legal.contactEmail}?subject=${encodeURIComponent("Nâng cấp gói Trả phí")}`;

  const groups: Group[] = [
    {
      title: "Giới hạn theo gói",
      rows: [
        { label: "Số kênh", hint: "Mỗi kênh là một thương hiệu, gồm tài khoản Facebook, YouTube, TikTok, Instagram, LinkedIn của thương hiệu đó", free: `${f.maxChannels} kênh`, paid: `${p.maxChannels} kênh` },
        { label: "Dung lượng thư viện media", hint: "Tổng video, ảnh và bản video có phụ đề", free: formatBytes(f.storageBytes), paid: formatBytes(p.storageBytes) },
        { label: "Đăng lên TikTok và Instagram", free: false, paid: true },
        { label: "AI của Cerno viết caption, đọc video (không cần tự gắn key)", free: f.cernoAi, paid: p.cernoAi },
        { label: "Tách video dài thành nhiều Short (AI chọn đoạn hay, khung dọc 9:16)", free: `Thử ${f.repurposeTrial} video`, paid: p.repurpose },
        { label: "AI nghe lời thoại của mỗi video", hint: "Dùng cho sửa bằng chữ, phụ đề, mục lục, tìm kiếm và tách Short", free: `${f.sttVideoSeconds / 60} phút đầu`, paid: `Tới ${p.sttVideoSeconds / 3600} giờ` },
        { label: "Gợi ý ý tưởng và viết kịch bản từ kênh của bạn", free: f.ideas, paid: p.ideas },
        { label: `Dịch phụ đề sang ${SUB_LANG_COUNT} ngôn ngữ`, free: f.translateSubs, paid: p.translateSubs },
      ],
    },
    {
      title: "Dùng chung cho mọi gói",
      rows: [
        { label: "Đăng Facebook, YouTube, LinkedIn", free: true, paid: true },
        { label: "Hẹn giờ và lịch đăng", free: true, paid: true },
        { label: "Sửa video nhanh, B-roll Pixabay, phụ đề tự động", free: true, paid: true },
        { label: "Sửa video bằng lời thoại, tìm từ đệm và câu nói lặp", free: true, paid: true },
        { label: "Làm sạch âm thanh", free: true, paid: true },
        { label: "Mục lục YouTube bằng AI", free: "Khoá AI của bạn", paid: true },
        { label: "Caption và hook bằng AI (khoá AI của bạn)", free: true, paid: true },
        { label: "Mỗi thư viện", free: `${MAX_SOCIAL_VIDEOS} video và ${MAX_SOCIAL_IMAGES} ảnh`, paid: `${MAX_SOCIAL_VIDEOS} video và ${MAX_SOCIAL_IMAGES} ảnh` },
        { label: "Dung lượng mỗi video, mỗi ảnh", free: `${MAX_VIDEO_BYTES / 1024 ** 3} GB, ${MAX_IMAGE_BYTES / 1024 / 1024} MB`, paid: `${MAX_VIDEO_BYTES / 1024 ** 3} GB, ${MAX_IMAGE_BYTES / 1024 / 1024} MB` },
      ],
    },
  ];

  const freeHas = [
    `${f.maxChannels} kênh: một thương hiệu đăng được lên Facebook, YouTube, LinkedIn`,
    `Thư viện ${formatBytes(f.storageBytes)} cho video và ảnh`,
    "Hẹn giờ, lịch đăng, sửa video nhanh, phụ đề tự động",
    "Sửa video bằng lời thoại, làm sạch âm thanh",
    "Caption, hook và mục lục YouTube bằng AI (khoá AI của bạn)",
    `Tách thử ${f.repurposeTrial} video dài thành Short (có dấu Cerno)`,
  ];
  const paidHas = [
    "Mọi thứ của gói Miễn phí",
    `${p.maxChannels} kênh, mỗi kênh đủ các nền tảng`,
    `Thư viện ${formatBytes(p.storageBytes)}, thoải mái cho video dài và bản có phụ đề`,
    "Thêm TikTok và Instagram",
    "AI của Cerno, không cần tự gắn key",
    "Tách video dài thành nhiều Short, không giới hạn, không dấu Cerno",
    `AI nghe hết video dài tới ${p.sttVideoSeconds / 3600} giờ`,
    "Gợi ý ý tưởng, viết kịch bản và dịch phụ đề",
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
            <strong>Hãy dùng thử gói Miễn phí trước.</strong> Gói Trả phí thêm TikTok, Instagram, AI của Cerno (không cần tự gắn
            key), tách video dài thành Short, gợi ý ý tưởng, dịch phụ đề, nhiều kênh và nhiều dung lượng hơn. Một giá cố định cho cả workspace.
          </p>
        </div>

        <AutoRenew />

        <div className={u.plans}>
          <section className={u.plan} aria-label="Gói Miễn phí">
            <h2>Miễn phí</h2>
            <p className={u.price}>0 đồng</p>
            <p className={u.per}>Dùng thử, không cần thẻ</p>
            <ul>{freeHas.map((t) => <li key={t}>{t}</li>)}</ul>
            <Link className={u.ghost} href="/publish">Bắt đầu miễn phí</Link>
          </section>
          <section className={`${u.plan} ${u.planPaid}`} aria-label="Gói Trả phí">
            <span className={u.ribbon}>Dành cho người quản lý nhiều kênh</span>
            <h2>Trả phí</h2>
            <p className={u.price}>{price}</p>
            <p className={u.per}>mỗi tháng, trả trước theo tháng, tự gia hạn bằng link chuyển khoản, huỷ lúc nào cũng được</p>
            <ul>{paidHas.map((t) => <li key={t}>{t}</li>)}</ul>
            <CheckoutButton fallbackHref={contact} priceText={price} />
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
                    <td className={u.paid}><CellValue v={r.paid} /></td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>

        <h2 className={u.cmpTitle}>Thanh toán</h2>
        <p className={u.fine}>
          Thanh toán qua chuyển khoản hoặc quét mã QR (PayOS), trả trước theo tháng. Bật tự gia hạn thì trước hạn 3 ngày Cerno gửi email kèm link chuyển khoản kỳ tiếp (ngân hàng không cho tự trừ tiền); tắt lúc nào cũng được và gói vẫn dùng đến hết hạn. Hết hạn thì workspace tự về gói Miễn phí: media và kênh đã có
          được giữ nguyên, chỉ không thêm được kênh mới hoặc tải thêm khi đã vượt hạn mức. Chỉ chủ workspace nâng cấp được.
        </p>

        <div className={u.cta}>
          <CheckoutButton fallbackHref={contact} priceText={price} />
          <Link className={u.ghost} href="/publish">Tiếp tục dùng miễn phí</Link>
        </div>
      </main>
    </div>
  );
}
