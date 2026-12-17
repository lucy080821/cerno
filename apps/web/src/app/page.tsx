import type { Metadata } from "next";
import Link from "next/link";
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/500.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource/be-vietnam-pro/700.css";
import "@fontsource/be-vietnam-pro/800.css";
import "@fontsource/noto-serif-display/latin-400.css";
import "@fontsource/noto-serif-display/vietnamese-400.css";
import { LangSwitch } from "@/components/i18n/LangSwitch";
import { Brand } from "@/components/Brand";
import { PlatformIcon } from "@/components/publish/PlatformIcon";
import {
  BentoCard, Cta, Eyebrow, FeatureRow, HeroFloats, IconDatabase, IconShield, IconTrash, MockPublish, Orbit,
  VizBroll, VizCalendar, VizAsk, VizCaption, VizLibrary,
} from "@/components/landing/parts";
import { site } from "@/lib/site";
import { jsonLd, siteUrl } from "@/lib/seo";
import { MAX_SOCIAL_IMAGES, MAX_SOCIAL_VIDEOS, MAX_VIDEO_BYTES, PLAN_LIMITS, PLAN_PRICE } from "@/lib/limits";
import { formatBytes } from "@/lib/plan";
import s from "./landing.module.css";

export const metadata: Metadata = {
  title: site.titles.vi,
  description:
    "Cerno: kho media có AI hiểu video của bạn. Tải video và ảnh một lần, sửa nhanh, viết caption bằng AI rồi đăng hoặc hẹn giờ lên Facebook, YouTube, TikTok, Instagram, LinkedIn.",
  alternates: { canonical: "/" },
};

/** Trang đầu sau khi đăng nhập (chưa đăng nhập thì middleware đưa qua trang đăng nhập rồi quay lại). */
const START = "/publish";
const GB = Math.round(MAX_VIDEO_BYTES / 1024 / 1024 / 1024);

// ---------------------------------------------------------------------------------------------
// Nội dung. Chỉ nói điều app đang làm được; con số giới hạn lấy từ hằng số thật.

/** Hai bước đầu: lợi ích trước, thao tác sau. */
const STEPS = [
  {
    title: "Tải vào thư viện",
    body: "Tải video và ảnh lên một lần. Gắn thẻ, lọc theo loại và trạng thái, tìm lại bất cứ lúc nào.",
  },
  {
    title: "Sửa nhanh và để AI viết caption",
    body: "Cắt đoạn thừa, xoá khoảng lặng, thêm chữ ngay trong Cerno; không cần sửa thì bấm bỏ qua. AI nghe lời thoại, xem vài khung hình rồi gợi ý caption riêng cho từng nền tảng.",
  },
  {
    title: "Đăng hoặc hẹn giờ",
    body: "Chọn nền tảng, đăng ngay hoặc hẹn theo giờ Việt Nam. Cerno đăng đúng giờ và báo trạng thái của từng nơi.",
  },
];

const PAGES: Array<{ name: string; body: string }> = [
  { name: "Thư viện video", body: "Tìm theo thẻ, nền tảng, trạng thái. Mở một video để xem chi tiết, đổi tên, đăng hoặc xoá." },
  { name: "Lịch đăng", body: "Xem bài đã hẹn theo tuần hoặc tháng. Kéo một bài sang ngày khác để đổi giờ." },
  { name: "Tìm B-roll", body: "Tìm video minh hoạ trên Pixabay ngay trong trình sửa, thêm vào đúng vị trí bạn đang đặt." },
  { name: "Hỏi AI về media", body: "Hỏi bằng tiếng Việt: bài nào đã hẹn, video nào chưa đăng, bài nào lỗi và cần làm gì tiếp." },
  { name: "Tách video dài thành Short", body: "Gói Trả phí: AI chọn các đoạn hay từ lời thoại, bạn duyệt rồi Cerno cắt thành Short khung dọc 9:16 nền mờ, có phụ đề. Video gốc vẫn được giữ nguyên." },
  { name: "Phụ đề tự động", body: "Tạo phụ đề từ lời thoại, sửa từng dòng và in vào video. Video gốc vẫn được giữ nguyên." },
  { name: "Ảnh và ảnh bìa", body: "Thư viện ảnh riêng với trình sửa cơ bản: cắt, chỉnh màu, bộ lọc và chữ. Chọn ảnh bìa cho từng bài." },
  { name: "Trạng thái và số liệu", body: "Theo dõi từng bài: đã đăng, đang xử lý, lỗi và lý do. Số lượt xem, thích, bình luận khi nền tảng cho phép." },
  { name: "Tài khoản", body: "Kết nối nhiều trang Facebook, kênh YouTube, tài khoản TikTok, Instagram và LinkedIn. Xem khi nào cần kết nối lại." },
];

const TRUST = [
  { title: "Video của bạn ở riêng", body: "Video lưu trong kho riêng tư. Chỉ bạn thấy trong Cerno; nền tảng chỉ nhận video khi bạn đăng." },
  { title: "AI chỉ chạy khi bạn bấm", body: "Gói Miễn phí dùng khóa AI bạn tự gắn; gói Trả phí đã có AI của Cerno, không cần gắn khóa. Nhận dạng lời thoại dùng dịch vụ chung của Cerno. Lời thoại và vài khung hình chỉ được gửi đi khi bạn bấm dùng AI." },
  { title: "Xóa khi bạn muốn", body: "Xóa video hoặc cả tài khoản ngay trong ứng dụng. Xóa video không gỡ bài đã đăng trên nền tảng." },
];

const MORE = [
  "Thư viện ảnh với trình sửa cơ bản: cắt, chỉnh màu, bộ lọc, chữ",
  "Phụ đề tự động từ lời thoại, in thẳng vào video",
  "Nhiều tài khoản cho cùng một nền tảng, chọn đích cho từng bài",
  "Hỏi AI về video, lịch đăng và bài lỗi bằng tiếng Việt",
];

const FAQ: Array<{ q: string; a: string }> = [
  {
    q: "Cerno khác gì các công cụ đăng bài?",
    a: "Cerno là kho media trước, đăng bài sau: video và ảnh nằm trong một thư viện có thẻ và tìm kiếm, AI nghe lời thoại và xem hình để hiểu nội dung, bạn sửa nhanh ngay trên trình duyệt, rồi mới chọn đăng hoặc hẹn giờ ở đâu.",
  },
  {
    q: "Cerno đăng video lên những nền tảng nào?",
    a: "Facebook (Reels và video), YouTube (Shorts và video dài) và LinkedIn ở mọi gói; TikTok và Instagram (Reels) ở gói Trả phí. Bạn kết nối tài khoản một lần, sau đó chọn nền tảng cho từng video.",
  },
  {
    q: "Video của tôi có được lưu không?",
    a: "Có, trong thư viện riêng tư của bạn để sửa, viết caption và đăng. Chỉ bạn xem được trong Cerno; các nền tảng chỉ nhận video khi bạn đăng.",
  },
  {
    q: "Có bắt buộc hẹn giờ không?",
    a: "Không. Bạn có thể đăng ngay hoặc hẹn theo giờ Việt Nam. YouTube và Facebook có hẹn giờ sẵn trên nền tảng; các nơi còn lại Cerno tự đăng đúng giờ.",
  },
  {
    q: "AI có đọc video của tôi không?",
    a: "Chỉ khi bạn bấm dùng AI. AI nghe lời thoại để viết caption và xem vài khung hình. Gói Miễn phí gửi tới nhà cung cấp AI bạn chọn bằng khóa của chính bạn; gói Trả phí dùng AI của Cerno (Anthropic) không cần khóa.",
  },
  {
    q: "Sửa video có bắt buộc không?",
    a: "Không. Ngay khi chọn video có nút Bỏ qua để tải bản gốc lên thư viện.",
  },
  {
    q: "B-roll từ Pixabay có dùng được không?",
    a: "Video B-roll lấy từ Pixabay theo giấy phép của Pixabay và được ghi nguồn trong trình sửa. Bạn tự kiểm tra điều khoản khi đăng.",
  },
  {
    q: "Cerno có tính phí không?",
    a: `Có gói Miễn phí và gói Trả phí ${PLAN_PRICE.paidMonthlyVnd.toLocaleString("vi-VN")} đồng mỗi tháng cho cả workspace. Gói Trả phí thêm TikTok, Instagram, AI của Cerno và tách video dài thành Short, cho ${PLAN_LIMITS.paid.maxChannels} kênh (mỗi kênh gồm các tài khoản nhiều nền tảng) và ${formatBytes(PLAN_LIMITS.paid.storageBytes)} thư viện, gói Miễn phí ${PLAN_LIMITS.free.maxChannels} kênh và ${formatBytes(PLAN_LIMITS.free.storageBytes)}.`,
  },
  {
    q: "Tôi có xóa được video và tài khoản không?",
    a: "Được, xóa video trong thư viện hoặc xóa cả tài khoản ngay trong ứng dụng. Xóa video trong Cerno không gỡ bài đã đăng trên nền tảng.",
  },
];

/** Các nền tảng hiện ở dải chạy dưới phần đầu trang. */
const PLATFORM_CHIPS: Array<{ name: string; p?: "facebook" | "youtube" | "tiktok" | "instagram" | "linkedin" }> = [
  { name: "Facebook", p: "facebook" },
  { name: "YouTube", p: "youtube" },
  { name: "TikTok", p: "tiktok" },
  { name: "Instagram", p: "instagram" },
  { name: "LinkedIn", p: "linkedin" },
];

const STATS: Array<{ n: string; label: string; note: string }> = [
  { n: "2 thư viện", label: "Video và ảnh", note: "Có thẻ, bộ lọc và tìm kiếm" },
  { n: "10 phút", label: "Lời thoại AI đọc mỗi video", note: "Cộng vài khung hình để hiểu cả hình ảnh" },
  { n: `${GB} GB`, label: "Dung lượng mỗi video", note: "Video dài và Short đều lưu được" },
];

/** Bốn ô bento hiện to (theo tên trong PAGES); các mục còn lại liệt kê gọn bên dưới. */
const BENTO_PAGES = ["Thư viện video", "Tìm B-roll", "Lịch đăng", "Hỏi AI về media"];

const FEATURE_LIST = [
  "Thư viện video và ảnh có thẻ, bộ lọc và tìm kiếm",
  "Viết caption bằng AI từ lời thoại và hình ảnh (gói Trả phí có sẵn AI của Cerno)",
  "Sửa nhanh: cắt, ghép, xoá khoảng lặng, chữ, B-roll Pixabay",
  "Phụ đề tự động in vào video",
  "Tách video dài thành nhiều Short bằng AI (gói Trả phí)",
  "Đăng lên Facebook, YouTube, TikTok, Instagram và LinkedIn, hẹn giờ theo giờ Việt Nam",
];

export default function HomePage() {
  const base = siteUrl();
  const graph = [
    {
      "@context": "https://schema.org",
      name: site.name,
      url: base,
      description: site.description,
      applicationCategory: "MultimediaApplication",
      operatingSystem: "Web",
      inLanguage: "vi",
      offers: [
        { "@type": "Offer", name: "Miễn phí", price: "0", priceCurrency: "VND" },
        { "@type": "Offer", name: "Trả phí", price: String(PLAN_PRICE.paidMonthlyVnd), priceCurrency: PLAN_PRICE.currency },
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

  const bento = BENTO_PAGES.map((name) => PAGES.find((pg) => pg.name === name)!);
  const morePages = PAGES.filter((pg) => !BENTO_PAGES.includes(pg.name));
  const vizs = [<VizLibrary key="l" />, <VizBroll key="b" />, <VizCalendar key="c" />, <VizAsk key="i" />];
  /** Bước thư viện dùng mô phỏng thư viện, bước sửa dùng ảnh minh hoạ (SVG), bước đăng dùng mô phỏng lịch đăng. */
  const mocks = [<VizLibrary key="l" />, <img key="e" className={s.illus} src="/img/landing/edit.svg" alt="" loading="lazy" />, <MockPublish key="p" />];
  const rowCta: Array<{ label: string; href: string }> = [
    { label: "Mở thư viện", href: START },
    { label: "Xem cách sửa nhanh", href: "#tinh-nang" },
    { label: "Xem lịch đăng", href: START },
  ];
  const trustIcons = [<IconShield key="s" />, <IconDatabase key="d" />, <IconTrash key="t" />];

  return (
    <div className={s.page}>
      {graph.map((g, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(g) }} />
      ))}

      <div className={s.announce}>
        <span className={s.announceTag}>Mới</span>
        <span>Sửa video nhanh và tìm B-roll ngay khi tải lên</span>
        <a href="#tinh-nang">Xem cách làm →</a>
      </div>

      <header className={s.top}>
        <nav className={s.nav} aria-label="Điều hướng chính">
          <Link href="/" className={s.logo} aria-label={site.name}>
            <Brand size={28} tone="strong" />
          </Link>
          <div className={s.navLinks}>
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
            <div className={s.pills}><span>Kho media có AI</span><span>Sửa · Viết caption · Đăng</span></div>
            <h1 className={s.h1}>Kho media có AI hiểu video của bạn</h1>
            <p className={s.lede}>
              Tải video và ảnh lên một lần. AI nghe lời thoại, xem hình để viết caption; sửa nhanh ngay trên trình duyệt; rồi đăng hoặc hẹn giờ lên Facebook, YouTube, TikTok, Instagram, LinkedIn khi bạn muốn.
            </p>
            <div className={s.ctas}>
              <Cta href={START}>Tải video lên</Cta>
              <Cta href="#bat-dau" tone="ghost">Xem cách làm</Cta>
            </div>
          </div>
          <HeroFloats />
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

        <section className={s.section} id="bat-dau" aria-labelledby="h-steps">
          <div className={s.head}>
            <Eyebrow>Bắt đầu</Eyebrow>
            <h2 className={s.h2} id="h-steps">Bắt đầu trong ba bước</h2>
            <p className={s.lead}>Không cài đặt. Mở trình duyệt, đăng nhập bằng Google hoặc mã gửi qua email.</p>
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

        <section className={s.section} id="ai" aria-labelledby="h-ai">
          <div className={s.head}>
            <Eyebrow>Trợ lý AI</Eyebrow>
            <h2 className={s.h2} id="h-ai">AI nghe, xem và viết cùng bạn</h2>
            <p className={s.lead}>Chỉ chạy khi bạn bật hoặc bấm dùng AI. Không dùng thì video không được gửi đi.</p>
          </div>
          <div className={s.rows}>
            <FeatureRow
              eyebrow="Viết caption"
              title="Caption riêng cho từng nền tảng, từ chính lời thoại"
              body="AI nghe lời thoại và xem vài khung hình, rồi gợi ý tiêu đề, mô tả và câu mở đầu. Bạn sửa rồi mới đăng."
              cta="Xem các câu hỏi về AI"
              href="#hoi-dap"
            >
              <VizCaption />
            </FeatureRow>
          </div>
          <dl className={s.pagesMore}>
            <div>
              <dt>Phụ đề in vào video</dt>
              <dd>Sửa từng dòng, chỉnh cỡ, màu và vị trí chữ, rồi in vào video. Video gốc vẫn được giữ nguyên.</dd>
            </div>
            <div>
              <dt>Tách Short bằng AI</dt>
              <dd>Gói Trả phí: AI đọc lời thoại, đề xuất các đoạn đáng cắt; bạn bỏ bớt hoặc chỉnh giờ rồi tạo Short khung dọc 9:16 có phụ đề.</dd>
            </div>
            <div>
              <dt>Khung hình được AI xem</dt>
              <dd>AI xem vài khung hình để hiểu hành động và chữ hiện trên màn hình. Khung hình không được lưu.</dd>
            </div>
          </dl>
        </section>

        <section className={s.section} id="tinh-nang" aria-labelledby="h-pages">
          <div className={s.head}>
            <Eyebrow>Tính năng</Eyebrow>
            <h2 className={s.h2} id="h-pages">Mọi thứ về video của bạn ở một chỗ</h2>
            <p className={s.lead}>Thư viện, lịch đăng và số liệu dùng chung một danh sách video nên luôn khớp nhau.</p>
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

        <section className={s.channels} aria-label="Nền tảng được hỗ trợ">
          <p>Xuất ra mọi nền tảng bạn đang dùng</p>
          <div className={s.marquee}>
            <ul className={s.track}>
              {[0, 1].map((copy) =>
                PLATFORM_CHIPS.map((c) => (
                  <li key={`${copy}-${c.name}`} aria-hidden={copy === 1 ? true : undefined} style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 600, color: "#14162b" }}>
                    {c.p && <PlatformIcon platform={c.p} size={22} />}
                    <span>{c.name}</span>
                  </li>
                )),
              )}
            </ul>
          </div>
        </section>

        <section className={s.section} id="bao-mat" aria-labelledby="h-trust">
          <div className={s.head}>
            <Eyebrow>Quyền riêng tư</Eyebrow>
            <h2 className={s.h2} id="h-trust">Video và khóa AI vẫn là của bạn</h2>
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
              <p className={s.lead}>Cùng một tài khoản, dùng khi bạn cần nhiều hơn đăng video.</p>
            </div>
            <ul>
              {MORE.map((m) => <li key={m}>{m}</li>)}
            </ul>
          </div>
        </section>

        <section className={s.section} id="bang-gia" aria-labelledby="h-price">
          <div className={s.head}>
            <Eyebrow>Bảng giá</Eyebrow>
            <h2 className={s.h2} id="h-price">Dùng thử miễn phí, nâng cấp khi cần thêm kênh</h2>
            <p className={s.lead}>Gói Trả phí thêm TikTok, Instagram, AI của Cerno, tách video dài thành Short, nhiều kênh và dung lượng hơn.</p>
          </div>
          <div className={s.plans}>
            <div className={s.plan}>
              <h3>Miễn phí</h3>
              <p className={s.price}>0 đồng</p>
              <p className={s.planNote}>không cần thẻ</p>
              <ul>
                <li>{`${PLAN_LIMITS.free.maxChannels} kênh: Facebook, YouTube, LinkedIn`}</li>
                <li>{`Thư viện ${formatBytes(PLAN_LIMITS.free.storageBytes)}`}</li>
                <li>{`Tải mỗi video tới ${GB} GB`}</li>
                <li>Đăng lên Facebook, YouTube, LinkedIn, hẹn giờ</li>
                <li>Sửa nhanh, B-roll Pixabay và phụ đề tự động</li>
                <li>Caption AI bằng khóa của bạn</li>
              </ul>
              <Cta href={START} tone="light">Bắt đầu miễn phí</Cta>
            </div>
            <div className={s.plan}>
              <h3>Trả phí</h3>
              <p className={s.price}>{`${PLAN_PRICE.paidMonthlyVnd.toLocaleString("vi-VN")} đồng`}</p>
              <p className={s.planNote}>mỗi tháng, cho cả workspace</p>
              <ul>
                <li>{`${PLAN_LIMITS.paid.maxChannels} kênh, mỗi kênh đăng được 5 nền tảng`}</li>
                <li>{`Thư viện ${formatBytes(PLAN_LIMITS.paid.storageBytes)}`}</li>
                <li>Mọi tính năng của gói Miễn phí</li>
                <li>Thêm TikTok và Instagram</li>
                <li>AI của Cerno, không cần tự gắn key</li>
                <li>Tách video dài thành nhiều Short</li>
                <li>Thanh toán qua QR hoặc chuyển khoản</li>
              </ul>
              <Cta href="/upgrade" tone="teal">Xem gói Trả phí</Cta>
            </div>
          </div>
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
              <h2 className={s.ctaTitle} id="h-cta">Tải video đầu tiên vào thư viện của bạn</h2>
              <p className={s.ctaLead}>Tải một video, để AI đọc và viết caption, đăng khi bạn muốn. Không cần thẻ.</p>
            </div>
            <div className={s.ctas}>
              <Cta href={START} tone="teal">Tải video lên</Cta>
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
            <p className={s.footAbout}>App quản lý media cho người làm nội dung: tải video một lần, sửa nhanh, đăng lên nhiều nền tảng và hẹn giờ.</p>
          </div>
          <nav aria-label="Sản phẩm">
            <h3>Sản phẩm</h3>
            <ul>
              <li><a href="#tinh-nang">Tính năng</a></li>
              <li><a href="#bang-gia">Bảng giá</a></li>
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
