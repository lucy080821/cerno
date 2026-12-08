import type { Metadata } from "next";
import Link from "next/link";
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/500.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource/be-vietnam-pro/700.css";
import "@fontsource/be-vietnam-pro/800.css";
import { ProfitPlayground } from "@/components/landing/ProfitPlayground";
import { LangSwitch } from "@/components/i18n/LangSwitch";
import { Brand } from "@/components/Brand";
import {
  BentoCard, Cta, Eyebrow, FeatureRow, HeroFloats, IconDatabase, IconShield, IconTrash, MockCosts, MockImport, MockSlip, Orbit,
  VizAlert, VizOrders, VizTrend, VizWaterfall,
} from "@/components/landing/parts";
import { sampleFee, sampleOrders, simulate } from "@/lib/landing/sample-shop";
import { compact } from "@/components/profit/format";
import { site } from "@/lib/site";
import { jsonLd, siteUrl } from "@/lib/seo";
import { MAX_DASHBOARDS_PER_WORKSPACE, MAX_SOURCES_PER_WORKSPACE, PLAN_LIMITS, PLAN_PRICE } from "@/lib/limits";
import s from "./landing.module.css";

export const metadata: Metadata = {
  title: `${site.name} | Lãi thật từng đơn Shopee, TikTok Shop`,
  description:
    "Cerno tính lãi thật của từng đơn hàng Shopee, TikTok Shop và các kênh khác: trừ phí sàn, giá vốn, quảng cáo, đơn hoàn hủy. Thử đổi giá bán trước khi đổi thật, nhận báo cáo và cảnh báo qua email, Telegram. Dùng thử miễn phí.",
  alternates: { canonical: "/" },
};

const nf = new Intl.NumberFormat("vi-VN");
const paidPrice = nf.format(PLAN_PRICE.paidMonthlyVnd);
/** Trang tải file đơn hàng; chưa đăng nhập thì middleware đưa qua trang đăng nhập rồi quay lại. */
const START = "/sources";

// ---------------------------------------------------------------------------------------------
// Nội dung. Chỉ nói điều app đang làm được; con số hạn mức lấy từ hằng số thật.

/** Công thức lãi một đơn, đúng như lib/profit/order-profit.ts. */
const FORMULA: Array<{ op: string; term: string; from: string }> = [
  { op: "", term: "Doanh thu thực", from: "Lấy từ file đơn xuất ở sàn. Đơn hủy và đơn hoàn trả tính bằng 0." },
  { op: "+", term: "Ship khách trả", from: "Có sẵn trong file đơn." },
  { op: "−", term: "Phí sàn", from: "Lấy trong file. Thiếu thì Cerno ước tính theo biểu phí ngành hàng của Shopee, TikTok Shop." },
  { op: "−", term: "Giá vốn", from: "Bạn nhập theo SKU một lần, hoặc dán cả bảng từ Excel." },
  { op: "−", term: "Quảng cáo", from: "Lấy trong file, hoặc tải báo cáo quảng cáo theo ngày để Cerno chia cho từng đơn." },
  { op: "=", term: "Lãi của đơn", from: "Đơn còn thiếu giá vốn không được tính, để không báo lãi ảo." },
];

const STEPS = [
  {
    title: "Tải file đơn hàng",
    body: "Xuất file Excel hoặc CSV từ Shopee, TikTok Shop, hoặc dùng sổ bán hàng tự ghi. Cerno nhận ra các cột, gộp mọi kênh vào một chỗ. Đơn bán qua Google Sheets thì nối một lần, Cerno tự cập nhật.",
  },
  {
    title: "Nhập giá vốn",
    body: "Gõ giá vốn của từng SKU hoặc dán cả bảng từ Excel. Mã biến thể (AO-001-DEN, AO-001-TRANG) dùng chung giá của mã gốc.",
  },
  {
    title: "Xem lãi và làm theo gợi ý",
    body: "Lãi từng đơn, từng sản phẩm, từng kênh hiện ngay. Cerno chỉ ra sản phẩm đang lỗ, quảng cáo đang ăn lãi, và để bạn thử đổi giá trước.",
  },
];

const PAGES: Array<{ name: string; body: string }> = [
  { name: "Lãi lỗ", body: "Tiền đi đâu: từ doanh thu tới lãi qua từng khoản phí. Lãi theo ngày, theo kênh, theo sản phẩm và lý do của các đơn lỗ." },
  { name: "Đơn hàng", body: "Lọc riêng đơn lỗ, đơn lãi mỏng, đơn thiếu giá vốn. Mở một đơn để thấy từng khoản đã trừ." },
  { name: "Sản phẩm và giá vốn", body: "Giá hòa vốn của mỗi sản phẩm và giá bán cần có để đạt biên lãi bạn muốn." },
  { name: "Hoàn và hủy", body: "Số tiền mất ở đơn hoàn, đơn hủy: quảng cáo đã chi và phí sàn vẫn bị thu khi hoàn tiền." },
  { name: "Chi phí", body: "Phí sàn, quảng cáo, ship shop chịu so với doanh thu. Nhập phí tự tính cho Lazada, Tiki." },
  { name: "Việc cần làm", body: "Gợi ý việc nên làm trước. Đánh dấu đã làm, Cerno so lãi trước và sau để bạn biết việc đó có ích không." },
  { name: "Báo cáo và cảnh báo", body: "Báo cáo lãi hằng tuần gửi qua email và Telegram. Cảnh báo khi lãi tụt hay tỷ lệ hoàn tăng bất thường." },
  { name: "Hỏi AI", body: "Hỏi \"tháng này sản phẩm nào lỗ nhiều nhất?\", AI tự tra trên đơn của bạn và trả lời kèm số liệu." },
];

const TRUST = [
  { title: "Không lưu thông tin người mua", body: "Cerno chỉ đọc các cột cần để tính lãi. Tên, số điện thoại, địa chỉ người mua không được đọc. File gốc không được lưu." },
  { title: "Dữ liệu của shop nào ở shop đó", body: "Mỗi tài khoản chỉ thấy dữ liệu của mình, được tách ngay ở tầng cơ sở dữ liệu." },
  { title: "Xóa khi bạn muốn", body: "Xóa nguồn dữ liệu hoặc cả tài khoản ngay trong ứng dụng. Dữ liệu không dùng để huấn luyện AI." },
];

const MORE = [
  "Dashboard tự thiết kế từ Google Sheets, đặt biểu đồ tự do, hơn 12 loại biểu đồ",
  "Ứng dụng riêng cho quảng cáo, mạng xã hội, website và SEO",
  "Chia sẻ bằng link, mời theo email, nhúng vào website",
  "Dự báo xu hướng, trường tính toán, lọc chéo giữa các biểu đồ",
];

const FAQ: Array<{ q: string; a: string }> = [
  {
    q: "Cerno tính lãi từng đơn Shopee, TikTok Shop như thế nào?",
    a: "Bạn tải file đơn hàng xuất từ sàn. Cerno gộp các kênh và tính lãi mỗi đơn bằng doanh thu thực cộng phí ship khách trả, trừ phí sàn, giá vốn và chi phí quảng cáo. Giá vốn bạn nhập theo mã sản phẩm. Đơn hoàn và đơn hủy vẫn tính phần tiền đã mất, như quảng cáo đã chi.",
  },
  {
    q: "File đơn không có phí sàn thì sao?",
    a: "Cerno ước tính phí theo biểu phí ngành hàng của Shopee và TikTok Shop (hoa hồng, phí giao dịch, phí cố định mỗi đơn) và ghi rõ đó là số ước tính. Với Lazada, Tiki, bạn tự nhập mức phí của mình.",
  },
  {
    q: "Công cụ thử đổi giá trên trang này có giống trong ứng dụng không?",
    a: "Cùng cách tính. Trên trang này công cụ chạy với shop mẫu hoặc số bạn nhập. Trong ứng dụng, nó chạy trên toàn bộ đơn hàng thật của bạn, và khi bạn đổi giá thật trên sàn, Cerno có thể đo lãi trước và sau.",
  },
  {
    q: "Cerno có lấy thông tin người mua không?",
    a: "Không. Cerno chỉ đọc các cột cần để tính lãi như mã đơn, ngày, sản phẩm, số lượng, tiền và phí. Tên, số điện thoại, địa chỉ người mua không được đọc, và file gốc không được lưu lại.",
  },
  {
    q: `${site.name} có miễn phí không và gói Trả phí giá bao nhiêu?`,
    a: `Có gói Miễn phí, không cần thẻ: lãi từng đơn, giá vốn, việc cần làm, tối đa ${MAX_SOURCES_PER_WORKSPACE} nguồn dữ liệu, báo cáo email hằng tuần và ${PLAN_LIMITS.free.alertRules} cảnh báo cơ bản. Gói Trả phí ${paidPrice}đ mỗi tháng cho cả cửa hàng (một giá cố định, không tính theo số người dùng) thêm báo cáo hằng ngày, phân tích do AI viết và đủ loại cảnh báo. Hiện chưa có thanh toán trực tuyến, bạn liên hệ để được nâng cấp.`,
  },
  {
    q: "Cerno có tự gửi báo cáo lãi cho tôi không?",
    a: "Có, qua email và Telegram: báo cáo định kỳ với doanh thu, lãi, biên lãi, số đơn lỗ, nhóm tăng giảm và biểu đồ, cùng cảnh báo khi chỉ số vượt ngưỡng hoặc thay đổi bất thường. Gói Miễn phí có báo cáo hằng tuần; gói Trả phí có thêm hằng ngày và hằng tháng.",
  },
  {
    q: "Tôi có cần biết Excel nâng cao hay lập trình không?",
    a: "Không. Bạn chỉ cần tải file sàn xuất ra và nhập giá vốn. Mọi phép tính, gộp kênh và biểu đồ Cerno làm sẵn.",
  },
  {
    q: "Dữ liệu cập nhật thế nào?",
    a: "Với file, bạn tải file mới khi muốn cập nhật; đơn trùng mã được thay bằng bản mới. Với Google Sheets, Cerno tự đọc lại vài giờ một lần. Kết nối thẳng với sàn đang được làm.",
  },
  {
    q: "Tôi có xóa được tài khoản và dữ liệu không?",
    a: "Được, ngay trong ứng dụng. Xóa tài khoản sẽ xóa toàn bộ dữ liệu, dashboard, ảnh đã tải lên và thu hồi quyền Google.",
  },
  {
    q: "Ngoài lãi từng đơn, Cerno còn làm được gì?",
    a: `${site.name} còn là công cụ tự thiết kế dashboard từ Google Sheets hoặc file CSV, Excel bất kỳ, có ứng dụng riêng cho quảng cáo, mạng xã hội, website và SEO, chia sẻ bằng link hoặc nhúng vào website. Gói Miễn phí có tối đa ${MAX_DASHBOARDS_PER_WORKSPACE} dashboard.`,
  },
];

/** Con số nói đúng điều ứng dụng làm (khớp công thức và hồ sơ phí ở trên), không phải số liệu khách hàng. */
/** Logo kênh bán và định dạng file ở dải chạy dưới phần đầu trang (ảnh nền trong suốt ở public/img/channels; `show` = chiều cao hiển thị). */
const CHANNEL_LOGOS = [
  { name: "Shopee", src: "/img/channels/shopee.webp", w: 376, h: 128, show: 26 },
  { name: "TikTok Shop", src: "/img/channels/tiktok-shop.webp", w: 616, h: 110, show: 24 },
  { name: "Lazada", src: "/img/channels/lazada.webp", w: 332, h: 96, show: 26 },
  { name: "Tiki", src: "/img/channels/tiki.webp", w: 166, h: 112, show: 30 },
  { name: "Google Sheets", src: "/img/channels/google-sheets.webp", w: 403, h: 120, show: 30 },
  { name: "Excel", src: "/img/channels/excel.webp", w: 119, h: 112, show: 30 },
  { name: "CSV", src: "/img/channels/csv.webp", w: 112, h: 112, show: 30 },
];

const STATS: Array<{ n: string; label: string; note: string }> = [
  { n: "3", label: "Khoản trừ vào mỗi đơn", note: "Phí sàn, giá vốn, quảng cáo" },
  { n: "2", label: "Biểu phí sàn ước tính sẵn", note: "Shopee và TikTok Shop" },
  { n: "0", label: "Thông tin người mua được đọc", note: "File gốc cũng không được lưu" },
];

/** Các trang hiện thành 4 ô lớn (theo tên trong PAGES); bốn trang còn lại liệt kê gọn bên dưới. */
const BENTO_PAGES = ["Lãi lỗ", "Đơn hàng", "Việc cần làm", "Báo cáo và cảnh báo"];

const FEATURE_LIST = [
  "Tải file đơn hàng Shopee, TikTok Shop và tính lãi từng đơn",
  "Giá vốn theo SKU, ước tính phí sàn theo ngành hàng",
  "Mô phỏng đổi giá bán, giá vốn, quảng cáo",
  "Việc cần làm và đo lãi trước, sau",
  "Báo cáo định kỳ và cảnh báo qua email, Telegram",
  "Hỏi AI trên dữ liệu đơn hàng",
  "Dashboard từ Google Sheets, chia sẻ và nhúng",
];

export default function HomePage() {
  const base = siteUrl();
  const graph = [
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: site.name,
      url: base,
      description: site.description,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      inLanguage: "vi",
      offers: [
        { "@type": "Offer", name: PLAN_LIMITS.free.label, price: "0", priceCurrency: PLAN_PRICE.currency },
        { "@type": "Offer", name: PLAN_LIMITS.paid.label, price: String(PLAN_PRICE.paidMonthlyVnd), priceCurrency: PLAN_PRICE.currency },
      ],
      featureList: FEATURE_LIST,
    },
    { "@context": "https://schema.org", "@type": "WebSite", name: site.name, url: base, inLanguage: "vi" },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ];

  // Số của shop mẫu trong hero: cùng dữ liệu và cùng cách tính với công cụ "Thử ngay" bên dưới.
  const orders = sampleOrders();
  const shop = simulate(orders, "", {}, sampleFee).before;
  const shopProfit = `${shop.profit < 0 ? "−" : "+"}${compact(Math.abs(shop.profit)).replace("-", "")}`;
  const shopMargin = shop.margin === null ? "—" : `${(shop.margin * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;

  const bento = BENTO_PAGES.map((name) => PAGES.find((pg) => pg.name === name)!);
  const morePages = PAGES.filter((pg) => !BENTO_PAGES.includes(pg.name));
  const vizs = [<VizWaterfall key="w" />, <VizOrders key="o" />, <VizAlert key="a" />, <VizTrend key="t" />];
  const mocks = [<MockImport key="i" />, <MockCosts key="c" />, <MockSlip key="s" />];
  const rowCta: Array<{ label: string; href: string }> = [
    { label: "Tải file đơn và xem lãi", href: START },
    { label: "Xem cách tính", href: "#cach-tinh" },
    { label: "Thử đổi giá ngay", href: "#thu-ngay" },
  ];
  const trustIcons = [<IconShield key="s" />, <IconDatabase key="d" />, <IconTrash key="t" />];

  return (
    <div className={s.page}>
      {graph.map((g, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(g) }} />
      ))}

      <div className={s.announce}>
        <span className={s.announceTag}>Mới</span>
        <span>Thử đổi giá trước khi đổi thật trên sàn</span>
        <a href="#thu-ngay">Thử ngay →</a>
      </div>

      <header className={s.top}>
        <nav className={s.nav} aria-label="Điều hướng chính">
          <Link href="/" className={s.logo} aria-label={site.name}>
            <Brand size={28} tone="strong" />
          </Link>
          <div className={s.navLinks}>
            <a href="#cach-tinh">Cách tính lãi</a>
            <a href="#tinh-nang">Tính năng</a>
            <a href="#bang-gia">Bảng giá</a>
            <a href="#hoi-dap">Hỏi đáp</a>
          </div>
          <div className={s.navActions}>
            <span className={s.navLang}><LangSwitch /></span>
            <Link href="/login" className={s.linkBtn}>Đăng nhập</Link>
            <Cta href={START} size="sm">Dùng thử miễn phí</Cta>
          </div>
        </nav>

        <div className={s.hero}>
          <div className={s.heroBody}>
            <div className={s.pills}><span>Lãi từng đơn</span><span>Shopee · TikTok Shop</span></div>
            <h1 className={s.h1}>Mỗi đơn bạn bán, lãi thật bao nhiêu?</h1>
            <p className={s.lede}>
              {`${site.name} gộp đơn Shopee, TikTok Shop và các kênh khác, trừ phí sàn, giá vốn, quảng cáo cho từng đơn, rồi cho bạn thử đổi giá trước khi đổi thật trên sàn.`}
            </p>
            <div className={s.ctas}>
              <Cta href={START}>Tải file đơn và xem lãi</Cta>
              <Cta href="#cach-tinh" tone="ghost">Xem cách tính</Cta>
            </div>
          </div>
          <HeroFloats orders={orders.length.toLocaleString("vi-VN")} profit={shopProfit} margin={shopMargin} tone={shop.profit < 0 ? "bad" : "good"} />
          <Orbit />
        </div>
      </header>

      <main>
        <ul className={s.stats}>
          {STATS.map((st) => (
            <li key={st.label}>
              <b>{st.n}</b>
              <span>{st.label}</span>
              <small>{st.note}</small>
            </li>
          ))}
        </ul>

        <section className={s.channels} aria-label="Kênh và định dạng được hỗ trợ">
          <p>Làm việc với file và kênh quen thuộc</p>
          {/* Chạy vô hạn: danh sách được vẽ hai lần, dịch sang trái đúng một nửa rồi lặp lại nên không có chỗ nối. Bản sao thứ hai chỉ để trang trí. */}
          <div className={s.marquee}>
            <ul className={s.track}>
              {[0, 1].map((copy) =>
                CHANNEL_LOGOS.map((c) => (
                  <li key={`${copy}-${c.name}`} aria-hidden={copy === 1 ? true : undefined}>
                    <img src={c.src} alt={copy === 1 ? "" : c.name} width={c.w} height={c.h} style={{ height: c.show }} decoding="async" />
                  </li>
                )),
              )}
            </ul>
          </div>
        </section>

        <section className={s.section} id="thu-ngay" aria-labelledby="h-tool">
          <div className={s.head}>
            <Eyebrow>Thử ngay</Eyebrow>
            <h2 className={s.h2} id="h-tool">Thử ngay: đổi giá bán, giá vốn hoặc quảng cáo</h2>
            <p className={s.lead}>Chạy trên một shop mẫu hoặc số của bạn. Không cần đăng nhập, không gửi gì lên máy chủ.</p>
          </div>
          <div className={s.stage}>
            <ProfitPlayground />
          </div>
        </section>

        <section className={s.section} id="cach-tinh" aria-labelledby="h-formula">
          <div className={s.head}>
            <Eyebrow>Cách tính lãi</Eyebrow>
            <h2 className={s.h2} id="h-formula">Lãi một đơn được tính thế nào</h2>
            <p className={s.lead}>Cùng một công thức cho mọi kênh. Mỗi khoản đều nói rõ lấy từ đâu, khoản nào là ước tính.</p>
          </div>
          <div className={s.formulaCard}>
            <ol className={s.formula}>
              {FORMULA.map((f) => (
                <li key={f.term} className={f.op === "=" ? s.termResult : s.term}>
                  <span className={s.op} aria-hidden={f.op === ""}>{f.op}</span>
                  <b>{f.term}</b>
                  <p>{f.from}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className={s.section} id="bat-dau" aria-labelledby="h-steps">
          <div className={s.head}>
            <Eyebrow>Bắt đầu</Eyebrow>
            <h2 className={s.h2} id="h-steps">Bắt đầu trong ba bước</h2>
            <p className={s.lead}>Không cài đặt. Mở trình duyệt, đăng nhập bằng Google và tải file.</p>
          </div>
          <div className={s.rows}>
            {STEPS.map((st, i) => (
              <FeatureRow
                key={st.title}
                eyebrow={`Bước ${i + 1}`}
                title={st.title}
                body={st.body}
                cta={rowCta[i]!.label}
                href={rowCta[i]!.href}
                reverse={i % 2 === 1}
              >
                {mocks[i]}
              </FeatureRow>
            ))}
          </div>
        </section>

        <section className={s.section} id="tinh-nang" aria-labelledby="h-pages">
          <div className={s.head}>
            <Eyebrow>Tính năng</Eyebrow>
            <h2 className={s.h2} id="h-pages">Có lãi từng đơn rồi, bạn xem được gì</h2>
            <p className={s.lead}>Mỗi việc một trang, tất cả cùng đọc từ một bảng đơn hàng nên số luôn khớp nhau.</p>
          </div>
          <div className={s.bentoWrap}>
            <div className={s.bentoGrid}>
              {bento.map((pg, i) => (
                <BentoCard key={pg.name} title={pg.name} body={pg.body} wide={i === 0 || i === 3}>
                  {vizs[i]}
                </BentoCard>
              ))}
            </div>
          </div>
          <dl className={s.pagesMore}>
            {morePages.map((pg) => (
              <div key={pg.name}>
                <dt>{pg.name}</dt>
                <dd>{pg.body}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className={s.section} id="bao-mat" aria-labelledby="h-trust">
          <div className={s.head}>
            <Eyebrow>Quyền riêng tư</Eyebrow>
            <h2 className={s.h2} id="h-trust">Số liệu của shop vẫn là của bạn</h2>
            <p className={s.lead}>
              Chi tiết trong <Link href="/privacy" className={s.inline}>Chính sách quyền riêng tư</Link>.
            </p>
          </div>
          <ul className={s.trust}>
            {TRUST.map((t, i) => (
              <li key={t.title}>
                <span className={s.trustIcon}>{trustIcons[i]}</span>
                <h3>{t.title}</h3>
                <p>{t.body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className={s.section} id="them" aria-labelledby="h-more">
          <div className={s.more}>
            <div>
              <h2 className={s.h3} id="h-more">{`${site.name} còn làm được`}</h2>
              <p className={s.lead}>Cùng một tài khoản, dùng khi bạn cần nhiều hơn số lãi.</p>
            </div>
            <ul>
              {MORE.map((m) => <li key={m}>{m}</li>)}
            </ul>
          </div>
        </section>

        <section className={s.section} id="bang-gia" aria-labelledby="h-price">
          <div className={s.head}>
            <Eyebrow>Bảng giá</Eyebrow>
            <h2 className={s.h2} id="h-price">Bắt đầu miễn phí, nâng cấp khi cần</h2>
            <p className={s.lead}>Một giá cố định cho cả cửa hàng, không tính theo số người dùng hay số đơn.</p>
          </div>
          <div className={s.plans}>
            <div className={s.plan}>
              <h3>Miễn phí</h3>
              <p className={s.price}>0 đồng</p>
              <p className={s.planNote}>dùng thử, không cần thẻ</p>
              <ul>
                <li>Lãi từng đơn, giá vốn, ước tính phí sàn</li>
                <li>Thử đổi giá, việc cần làm, đo lãi trước và sau</li>
                <li>{`Tối đa ${MAX_SOURCES_PER_WORKSPACE} nguồn dữ liệu, ${MAX_DASHBOARDS_PER_WORKSPACE} dashboard`}</li>
                <li>{`Báo cáo email hằng tuần, ${PLAN_LIMITS.free.alertRules} cảnh báo cơ bản`}</li>
                <li>Hỏi AI bằng mô hình miễn phí (không có Claude)</li>
              </ul>
              <Cta href={START} tone="light">Bắt đầu miễn phí</Cta>
            </div>
            <div className={`${s.plan} ${s.planPaid}`}>
              <h3>Trả phí</h3>
              <p className={s.price}>{`${paidPrice} đồng`}<small> / tháng</small></p>
              <p className={s.planNote}>một giá cho mỗi cửa hàng</p>
              <ul>
                <li>Mọi thứ của gói Miễn phí</li>
                <li>Claude (AI nâng cao) để hỏi sâu và viết báo cáo</li>
                <li>{`Báo cáo hằng ngày, tuần, tháng cho ${PLAN_LIMITS.paid.reportSubscriptions} người nhận`}</li>
                <li>AI viết phân tích lãi riêng cho từng người nhận</li>
                <li>{`Đủ 5 loại cảnh báo, tối đa ${PLAN_LIMITS.paid.alertRules} cảnh báo`}</li>
                <li>{`Tới ${PLAN_LIMITS.paid.maxSources} nguồn dữ liệu`}</li>
              </ul>
              <Cta href="/upgrade" tone="teal">Xem chi tiết và nâng cấp</Cta>
            </div>
          </div>
          <p className={s.note}>Hiện chưa có thanh toán trực tuyến: bạn liên hệ để được nâng cấp thủ công.</p>
        </section>

        <section className={s.section} id="hoi-dap" aria-labelledby="h-faq">
          <div className={s.head}>
            <Eyebrow>Hỏi đáp</Eyebrow>
            <h2 className={s.h2} id="h-faq">Câu hỏi thường gặp</h2>
          </div>
          <div className={s.faq}>
            {FAQ.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className={s.cta} aria-labelledby="h-cta">
          <div className={s.ctaBanner}>
            <div>
              <h2 className={s.ctaTitle} id="h-cta">Xem lãi thật của shop bạn trong vài phút</h2>
              <p className={s.ctaLead}>Tải một file đơn hàng, nhập giá vốn, thế là xong. Không cần thẻ.</p>
            </div>
            <div className={s.ctas}>
              <Cta href={START} tone="teal">Tải file đơn và xem lãi</Cta>
              <Cta href="/login" tone="outline">Đăng nhập</Cta>
            </div>
          </div>
        </section>
      </main>

      <footer className={s.foot}>
        <div className={s.footGrid}>
          <div>
            <Link href="/" className={s.logo} aria-label={site.name}>
              <Brand size={26} tone="strong" />
            </Link>
            <p className={s.footAbout}>Lãi thật từng đơn cho người bán online. Dùng file đơn hàng, Google Sheets hoặc file CSV, Excel làm nguồn dữ liệu.</p>
          </div>
          <nav aria-label="Sản phẩm">
            <h3>Sản phẩm</h3>
            <ul>
              <li><a href="#cach-tinh">Cách tính lãi</a></li>
              <li><a href="#tinh-nang">Tính năng</a></li>
              <li><Link href="/upgrade">Bảng giá</Link></li>
              <li><Link href="/guide">Hướng dẫn sử dụng</Link></li>
              <li><a href="#hoi-dap">Hỏi đáp</a></li>
            </ul>
          </nav>
          <nav aria-label="Pháp lý và liên hệ">
            <h3>Pháp lý</h3>
            <ul>
              <li><Link href="/privacy">Chính sách quyền riêng tư</Link></li>
              <li><Link href="/terms">Điều khoản sử dụng</Link></li>
              <li><a href={`mailto:${site.legal.contactEmail}`}>Liên hệ</a></li>
            </ul>
          </nav>
        </div>
        <div className={s.footBottom}>
          <p>© {new Date().getFullYear()} {site.name}. {site.legal.operator}.</p>
          <LangSwitch />
        </div>
      </footer>
    </div>
  );
}
