import type { Metadata } from "next";
import Link from "next/link";
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/500.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource/be-vietnam-pro/700.css";
import "@fontsource/be-vietnam-pro/800.css";
import { LangSwitch } from "@/components/i18n/LangSwitch";
import { Brand } from "@/components/Brand";
import { LangShot } from "@/components/landing/LangShot";
import { site } from "@/lib/site";
import { jsonLd, siteUrl } from "@/lib/seo";
import { MAX_VIDEO_BYTES, PLAN_LIMITS, PLAN_PRICE } from "@/lib/limits";
import { SUB_LANGS } from "@/lib/publish/subtitles";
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

const STEPS = [
  { title: "Tải vào thư viện", body: "Tải video và ảnh lên một lần. Gắn thẻ, lọc theo loại và trạng thái, tìm lại bất cứ lúc nào." },
  { title: "Sửa nhanh và để AI viết caption", body: "Cắt đoạn thừa, xoá khoảng lặng, thêm chữ ngay trong Cerno. AI nghe lời thoại, xem vài khung hình rồi gợi ý caption riêng cho từng nền tảng." },
  { title: "Đăng hoặc hẹn giờ", body: "Chọn nền tảng, đăng ngay hoặc hẹn theo giờ Việt Nam. Cerno đăng đúng giờ và báo trạng thái của từng nơi." },
];

/** Sáu màn hình hiện ở lưới ảnh chụp thật (tên file trong public/img/landing/<vi|en>). */
const TILES = [
  { shot: "library", name: "Thư viện video" },
  { shot: "images", name: "Thư viện ảnh" },
  { shot: "editor", name: "Sửa video nhanh" },
  { shot: "image-editor", name: "Sửa ảnh" },
  { shot: "composer", name: "Soạn bài đăng" },
  { shot: "customize", name: "Tùy chỉnh thư viện" },
];

const CARDS = [
  { icon: "AI", title: "AI hiểu nội dung", body: "Nghe lời thoại, xem vài khung hình rồi gợi ý tiêu đề, mô tả và hook riêng cho từng nền tảng." },
  { icon: "✂", title: "Sửa nhanh trên trình duyệt", body: "Cắt ghép, xoá khoảng lặng, thêm chữ và B-roll. Video gốc luôn được giữ nguyên." },
  { icon: "▶", title: "Đăng đúng giờ", body: "Facebook, YouTube, TikTok, Instagram, LinkedIn. Theo dõi trạng thái từng bài ở một nơi." },
];

const LONG_HOURS = PLAN_LIMITS.paid.sttVideoSeconds / 3600;

/** Công cụ cho người làm video. `shot` = ảnh chụp app theo ngôn ngữ; `photo` = ảnh minh hoạ lấy từ Pixabay (public/img/landing). */
const CREATOR: Array<{ shot?: string; photo?: string; title: string; body: string; paid?: boolean }> = [
  { shot: "speech", title: "Sửa video bằng chữ", body: "Video hiện thành lời thoại. Bôi từ hay câu muốn bỏ rồi bấm cắt, đoạn video đó mất theo. Cerno tự tìm từ đệm và câu nói lặp, bạn duyệt trước khi cắt." },
  { shot: "ideas", title: "Hết bí ý tưởng", body: "AI đọc những video bạn đã làm và lượt xem của chúng, gợi ý video nên làm tiếp rồi viết sẵn kịch bản để bạn quay.", paid: true },
  { shot: "translate", title: "Phụ đề nhiều thứ tiếng", body: `Dịch phụ đề sang ${Object.keys(SUB_LANGS).length} ngôn ngữ, giữ nguyên thời gian từng dòng. Tải file .srt hoặc in vào video (riêng tiếng Trung, Nhật, Hàn, Thái chỉ có .srt).`, paid: true },
  { shot: "chapters", title: "Mục lục YouTube", body: "AI chia video dài thành các mục có mốc giờ và đặt sẵn vào phần mô tả." },
  { photo: "earphones", title: "Âm thanh sạch hơn", body: "Một nút để khử ồn nền và đưa âm lượng về mức chuẩn của YouTube, TikTok." },
  { photo: "camera", title: "Nghe hết video dài", body: `AI nghe trọn video tới ${LONG_HOURS} giờ để làm phụ đề, mục lục và chọn đoạn cắt Short.`, paid: true },
];

const TRUST = [
  { title: "Video của bạn ở riêng", body: "Video lưu trong kho riêng tư. Chỉ bạn thấy trong Cerno; nền tảng chỉ nhận video khi bạn đăng." },
  { title: "AI chỉ chạy khi bạn bấm", body: "Gói Miễn phí dùng khóa AI bạn tự gắn; gói Trả phí đã có AI của Cerno, không cần gắn khóa. Nhận dạng lời thoại dùng dịch vụ chung của Cerno. Lời thoại và vài khung hình chỉ được gửi đi khi bạn bấm dùng AI." },
  { title: "Xóa khi bạn muốn", body: "Xóa video hoặc cả tài khoản ngay trong ứng dụng. Xóa video không gỡ bài đã đăng trên nền tảng." },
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
    a: `Có gói Miễn phí và gói Trả phí ${PLAN_PRICE.paidMonthlyVnd.toLocaleString("vi-VN")} đồng mỗi tháng cho cả workspace. Gói Trả phí thêm TikTok, Instagram, AI của Cerno, tách video dài thành Short, gợi ý ý tưởng và dịch phụ đề, cho ${PLAN_LIMITS.paid.maxChannels} kênh (mỗi kênh gồm các tài khoản nhiều nền tảng) và ${formatBytes(PLAN_LIMITS.paid.storageBytes)} thư viện, gói Miễn phí ${PLAN_LIMITS.free.maxChannels} kênh và ${formatBytes(PLAN_LIMITS.free.storageBytes)}.`,
  },
  {
    q: "Tôi có xóa được video và tài khoản không?",
    a: "Được, xóa video trong thư viện hoặc xóa cả tài khoản ngay trong ứng dụng. Xóa video trong Cerno không gỡ bài đã đăng trên nền tảng.",
  },
];

const STATS: Array<{ n: string; label: string; note: string }> = [
  { n: "2 thư viện", label: "Video và ảnh", note: "Có thẻ, bộ lọc và tìm kiếm" },
  { n: `${LONG_HOURS} giờ`, label: "Lời thoại AI nghe mỗi video (gói Trả phí)", note: "Cộng vài khung hình để hiểu cả hình ảnh" },
  { n: `${GB} GB`, label: "Dung lượng mỗi video", note: "Video dài và Short đều lưu được" },
  { n: "5", label: "Nền tảng đăng được", note: "Facebook, YouTube, TikTok, Instagram, LinkedIn" },
];

const FEATURE_LIST = [
  "Thư viện video và ảnh có thẻ, bộ lọc và tìm kiếm",
  "Viết caption bằng AI từ lời thoại và hình ảnh (gói Trả phí có sẵn AI của Cerno)",
  "Sửa nhanh: cắt, ghép, xoá khoảng lặng, chữ, B-roll Pixabay",
  "Phụ đề tự động in vào video, dịch sang ngôn ngữ khác (gói Trả phí)",
  "Sửa video bằng lời thoại, tìm từ đệm và câu nói lặp, làm sạch âm thanh",
  "Mục lục YouTube bằng AI, gợi ý ý tưởng và kịch bản (gói Trả phí)",
  `Tách video dài thành nhiều Short bằng AI (gói Miễn phí thử được ${PLAN_LIMITS.free.repurposeTrial} video)`,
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

  return (
    <div className={s.page}>
      {graph.map((g, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(g) }} />
      ))}

      <header className={s.top}>
        <nav className={s.nav} aria-label="Điều hướng chính">
          <Link href="/" className={s.logo} aria-label={site.name}>
            <Brand size={30} tone="strong" />
          </Link>
          <div className={s.navLinks}>
            <a href="#tinh-nang">Tính năng</a>
            <a href="#cong-cu">Cho người làm video</a>
            <a href="#bat-dau">Cách dùng</a>
            <a href="#bang-gia">Bảng giá</a>
            <a href="#hoi-dap">Hỏi đáp</a>
          </div>
          <div className={s.navEnd}>
            <LangSwitch />
            <Link href="/login" className={s.navLogin}>Đăng nhập</Link>
            <Link href={START} className={s.btn}>Dùng thử miễn phí</Link>
          </div>
        </nav>
      </header>

      <main>
        <section className={s.hero}>
          <div className={`${s.wrap} ${s.heroGrid}`}>
            <div>
              <h1 className={s.h1}>Kho media có AI hiểu video của bạn</h1>
              <ul className={s.ticks}>
                <li>Thư viện video và ảnh có thẻ, bộ lọc, tìm kiếm</li>
                <li>AI nghe lời thoại, xem hình để viết caption</li>
                <li>Sửa nhanh ngay trên trình duyệt, không cần cài đặt</li>
                <li>Đăng hoặc hẹn giờ lên 5 nền tảng</li>
              </ul>
              <Link href={START} className={s.pill}>Tải video lên · miễn phí</Link>
            </div>
            <div className={s.heroShot}>
              <LangShot name="library" alt="Thư viện video" className={s.heroImg} priority />
              <span className={s.badge}><b>01</b>Sửa video</span>
              <span className={s.badge}><b>02</b>Viết caption</span>
              <span className={s.badge}><b>03</b>Đăng bài</span>
            </div>
          </div>
        </section>

        <section className={s.intro} id="gioi-thieu">
          <div className={`${s.wrap} ${s.introGrid}`}>
            <div>
              <p>Cerno là kho media dành cho người làm nội dung: tải video và ảnh lên một lần, để AI hiểu nội dung, sửa nhanh rồi mới chọn đăng ở đâu.</p>
              <p>Khác với các công cụ chỉ lo việc đăng bài, mọi thứ bắt đầu từ thư viện của bạn: tìm lại được, gắn thẻ được, dùng lại được.</p>
              <ul className={s.dots}>
                <li>{`Video ngắn và video dài tới ${GB} GB`}</li>
                <li>Thư viện ảnh với trình sửa cơ bản</li>
                <li>Phụ đề tự động in vào video</li>
                <li>Giờ đăng theo giờ Việt Nam</li>
              </ul>
              <Link href={START} className={s.btn}>Bắt đầu miễn phí</Link>
            </div>
            <LangShot name="detail" alt="Chi tiết video" className={s.introImg} />
          </div>
        </section>

        <section className={s.cards} id="tinh-nang" aria-label="Điểm nổi bật">
          <div className={`${s.wrap} ${s.cardsGrid}`}>
            {CARDS.map((c) => (
              <div key={c.title} className={s.card}>
                <span className={s.cardIcon} aria-hidden>{c.icon}</span>
                <h3>{c.title}</h3>
                <p>{c.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className={s.creator} id="cong-cu" aria-labelledby="h-creator">
          <div className={s.wrap}>
            <h2 className={s.h2} id="h-creator">Làm video nhanh hơn</h2>
            <p className={s.sub}>Từ lúc nghĩ ý tưởng tới lúc đăng, việc tốn thời gian để Cerno làm trước.</p>
            <div className={s.creatorGrid}>
              {CREATOR.map((x) => (
                <article key={x.title} className={s.tool}>
                  <div className={s.toolPic}>
                    {x.shot ? <LangShot name={x.shot} alt={x.title} /> : <img src={`/img/landing/${x.photo}.webp`} alt="" width={900} height={563} loading="lazy" decoding="async" />}
                  </div>
                  <div className={s.toolText}>
                    <h3>{x.title}</h3>
                    <p>{x.body}</p>
                    {x.paid && <span className={s.toolPaid}>Gói Trả phí</span>}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className={s.tiles} aria-labelledby="h-tiles">
          <div className={s.wrap}>
            <h2 className={s.h2} id="h-tiles">Các màn hình của Cerno</h2>
            <p className={s.sub}>Ảnh chụp từ ứng dụng với dữ liệu mẫu.</p>
            <div className={s.tileGrid}>
              {TILES.map((x) => (
                <figure key={x.shot} className={s.tile}>
                  <LangShot name={x.shot} alt={x.name} />
                  <figcaption>{x.name}</figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>

        <section className={s.stats} aria-label="Con số">
          <div className={`${s.wrap} ${s.statsGrid}`}>
            {STATS.map((x) => (
              <div key={x.label}>
                <b>{x.n}</b>
                <span>{x.label}</span>
              </div>
            ))}
          </div>
        </section>

        <section className={s.steps} id="bat-dau" aria-labelledby="h-steps">
          <div className={s.wrap}>
            <h2 className={s.h2} id="h-steps">Bắt đầu trong ba bước</h2>
            <ol className={s.stepGrid}>
              {STEPS.map((st, i) => (
                <li key={st.title}>
                  <b>{i + 1}</b>
                  <h3>{st.title}</h3>
                  <p>{st.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className={s.trust} id="bao-mat" aria-labelledby="h-trust">
          <div className={s.wrap}>
            <h2 className={s.h2} id="h-trust">Video và khóa AI vẫn là của bạn</h2>
            <p className={s.sub}>
              Chi tiết trong <Link href="/privacy" className={s.inline}>Chính sách quyền riêng tư</Link>.
            </p>
            <ul className={s.trustGrid}>
              {TRUST.map((x) => (
                <li key={x.title}>
                  <h3>{x.title}</h3>
                  <p>{x.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className={s.pricing} id="bang-gia" aria-labelledby="h-price">
          <div className={s.wrap}>
            <h2 className={s.h2} id="h-price">Dùng thử miễn phí, nâng cấp khi cần thêm kênh</h2>
            <p className={s.sub}>Gói Trả phí thêm TikTok, Instagram, AI của Cerno, tách video dài thành Short, nhiều kênh và dung lượng hơn.</p>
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
                  <li>Sửa video bằng chữ, làm sạch âm thanh</li>
                  <li>Caption và mục lục AI bằng khóa của bạn</li>
                  <li>{`Tách thử ${PLAN_LIMITS.free.repurposeTrial} video dài thành Short`}</li>
                </ul>
                <Link href={START} className={s.btn}>Bắt đầu miễn phí</Link>
              </div>
              <div className={`${s.plan} ${s.planPaid}`}>
                <h3>Trả phí</h3>
                <p className={s.price}>{`${PLAN_PRICE.paidMonthlyVnd.toLocaleString("vi-VN")} đồng`}</p>
                <p className={s.planNote}>mỗi tháng, cho cả workspace</p>
                <ul>
                  <li>{`${PLAN_LIMITS.paid.maxChannels} kênh, mỗi kênh đăng được 5 nền tảng`}</li>
                  <li>{`Thư viện ${formatBytes(PLAN_LIMITS.paid.storageBytes)}`}</li>
                  <li>Mọi tính năng của gói Miễn phí</li>
                  <li>Thêm TikTok và Instagram</li>
                  <li>AI của Cerno, không cần tự gắn key</li>
                  <li>Tách video dài thành nhiều Short, không dấu Cerno</li>
                  <li>{`AI nghe hết video dài tới ${LONG_HOURS} giờ`}</li>
                  <li>Gợi ý ý tưởng, kịch bản và dịch phụ đề</li>
                  <li>Thanh toán qua QR hoặc chuyển khoản</li>
                </ul>
                <Link href="/upgrade" className={`${s.btn} ${s.btnWhite}`}>Xem gói Trả phí</Link>
              </div>
            </div>
          </div>
        </section>

        <section className={s.faqSec} id="hoi-dap" aria-labelledby="h-faq">
          <div className={s.wrap}>
            <h2 className={s.h2} id="h-faq">Câu hỏi thường gặp</h2>
            <div className={s.faq}>
              {FAQ.map((f, i) => (
                <details key={f.q} open={i === 0}>
                  <summary>{f.q}</summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className={s.cta} aria-labelledby="h-cta">
          <div className={s.wrap}>
            <h2 id="h-cta">Tải video đầu tiên vào thư viện của bạn</h2>
            <p>Tải một video, để AI đọc và viết caption, đăng khi bạn muốn. Không cần thẻ.</p>
            <Link href={START} className={`${s.btn} ${s.btnWhite}`}>Dùng thử miễn phí</Link>
          </div>
        </section>
      </main>

      <footer className={s.foot}>
        <div className={`${s.wrap} ${s.footGrid}`}>
          <div>
            <Link href="/" className={s.footLogo} aria-label={site.name}>
              <Brand size={26} tone="strong" />
            </Link>
            <p>App quản lý media cho người làm nội dung: tải video một lần, sửa nhanh, đăng lên nhiều nền tảng và hẹn giờ.</p>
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
            </ul>
          </nav>
          <nav aria-label="Liên hệ">
            <h3>Liên hệ</h3>
            <ul>
              <li><a href={`mailto:${site.legal.contactEmail}`}>{site.legal.contactEmail}</a></li>
              <li><a href={`mailto:${site.legal.infoEmail}`}>{site.legal.infoEmail}</a></li>
            </ul>
          </nav>
        </div>
        <div className={`${s.wrap} ${s.footBottom}`}>
          <p>© {new Date().getFullYear()} {site.name}. {site.legal.operator}.</p>
          <LangSwitch />
        </div>
      </footer>
    </div>
  );
}
