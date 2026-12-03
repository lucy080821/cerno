import Link from "next/link";
import { Brand } from "@/components/Brand";
import { VERTICAL_GUIDE, type GuideStep } from "@/lib/verticals/guide";
import { verticalById, type VerticalId } from "@/lib/verticals/registry";
import css from "./guide.module.css";

/** `**đậm**` trong đoạn văn của hướng dẫn thành <b>; mọi chữ khác giữ nguyên (React tự thoát ký tự đặc biệt). */
function rich(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith("**") ? <b key={i}>{part.slice(2, -2)}</b> : part));
}

// Hình rộng 1120px nên trên điện thoại chữ trong hình rất nhỏ: chạm vào hình mở bản gốc để phóng to bằng hai ngón.
function Figure({ image }: { image: NonNullable<GuideStep["image"]> }) {
  const src = `/img/guide/${image.name}.webp`;
  return (
    <a href={src} target="_blank" rel="noopener" aria-label={`${image.alt} (mở ảnh lớn)`} style={{ display: "block" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="fig" src={src} alt={image.alt} loading="lazy" />
    </a>
  );
}

/** Hướng dẫn sử dụng riêng của một subdomain (bán hàng, quảng cáo, mạng xã hội, website và SEO). Chỉ tiếng Việt. */
export function VerticalGuide({ id, signedIn }: { id: VerticalId; signedIn: boolean }) {
  const g = VERTICAL_GUIDE[id];
  const v = verticalById(id);
  return (
    <main className={css.page} data-vertical={id} style={{ ["--vg" as string]: v.accent }}>
      <header className={css.vgTop}>
        <Link href={signedIn ? v.entry : "/"} prefetch={false}><Brand size={26} tone="strong" /></Link>
        <span className={css.spacer} />
        <Link href="/apps" prefetch={false}>Tất cả ứng dụng</Link>
        <Link href={signedIn ? v.entry : "/login"} prefetch={false}><b>{signedIn ? "Mở ứng dụng" : "Đăng nhập"}</b></Link>
      </header>
      <span className={css.vgBadge}><i />{v.name}</span>
      <h1>{g.title}</h1>
      <p className="lead">{g.lead}</p>
      <p className={css.tapHint}>Trên điện thoại, chạm vào ảnh để mở ảnh lớn rồi phóng to.</p>
      <nav className={css.vgToc} aria-label="Mục lục">
        {g.steps.map((s, i) => <a key={i} href={`#b${i + 1}`}>{s.title.replace(/^Bước \d+\.\s*/, "")}</a>)}
        {g.columns.length > 0 && <a href="#cot">Tên cột</a>}
        <a href="#phan-tich">{g.insightsTitle}</a>
        <a href="#hoi">Hỏi nhanh</a>
      </nav>

      {g.steps.map((s, i) => (
        <section key={i} id={`b${i + 1}`}>
          <h2>{s.title}</h2>
          {s.body.map((p, j) => <p key={j}>{rich(p)}</p>)}
          {s.image && <Figure image={s.image} />}
        </section>
      ))}

      {g.columns.length > 0 && (
        <section id="cot">
          <h2>Tên cột để Cerno tự nhận</h2>
          <p>Đặt tên cột trong file đúng như dưới đây thì mọi cột tự khớp. Tên khác vẫn dùng được: Cerno đoán trước và bạn chỉnh ở bước ghép cột. Cột không bắt buộc có thể bỏ trống.</p>
          {g.columns.map((c) => (
            <div key={c.template}>
              <h3 className={css.vgSub}>{c.template}</h3>
              <table className={css.vgTable}>
                <thead><tr><th>Cột</th><th></th><th>Ý nghĩa</th></tr></thead>
                <tbody>
                  {c.rows.map(([name, required, meaning]) => (
                    <tr key={name}>
                      <td>{name}</td>
                      <td>{required ? <span className={css.vgReq}>Bắt buộc</span> : <span className={css.vgOpt}>Tuỳ chọn</span>}</td>
                      <td>{meaning}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </section>
      )}

      <section id="phan-tich">
        <h2>{g.insightsTitle}</h2>
        <ul>{g.insights.map((t, i) => <li key={i}>{t}</li>)}</ul>
      </section>

      <section className="faq" id="hoi">
        <h2>Hỏi nhanh</h2>
        {g.faq.map((f) => (
          <div key={f.q}>
            <b>{f.q}</b>
            <p>{f.a}</p>
          </div>
        ))}
        <b>Dữ liệu của tôi có an toàn không?</b>
        <p>File gốc không được lưu, chỉ các dòng và cột bạn nhập. Chi tiết ở <Link href="/privacy">Chính sách quyền riêng tư</Link>. Hướng dẫn chung cho mọi ứng dụng ở <Link href="/guide?all=1">trang hướng dẫn tổng</Link>.</p>
      </section>
    </main>
  );
}
