import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppIcon } from "@/components/apps/AppIcons";
import { Brand } from "@/components/Brand";
import { LangSwitch } from "@/components/i18n/LangSwitch";
import css from "@/components/verticals/vertical-home.module.css";
import { templatesOfVertical } from "@/content/templates";
import { createClient } from "@/lib/supabase/server";
import { PLAN_LIMITS, PLAN_PRICE } from "@/lib/limits";
import { PUBLISH_COPY, VERTICAL_COPY } from "@/lib/verticals/copy";
import { isPublishOnly, isVerticalId, verticalById } from "@/lib/verticals/registry";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const v = isVerticalId(id) ? verticalById(id) : null;
  return { title: v ? `Cerno ${v.name}` : "Cerno", description: v?.blurb };
}

/**
 * Trang chủ của subdomain vertical (ad., social., digital.): middleware rewrite "/" về đây. Công khai: ai cũng xem được mẫu và tải
 * file mẫu; đăng nhập mới tải dữ liệu và tạo dashboard. Màu nhấn lấy từ `data-vertical` (globals.css).
 */
export default async function VerticalHome({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isVerticalId(id)) notFound();
  const v = verticalById(id);
  const copy = VERTICAL_COPY[id];
  if (v.home !== "landing" || !copy) notFound();

  let signedIn = false;
  try {
    const supabase = await createClient();
    signedIn = !!(await supabase.auth.getUser()).data.user;
  } catch {
    /* chưa cấu hình Supabase: coi như chưa đăng nhập */
  }
  const pub = isPublishOnly(id) ? PUBLISH_COPY[id] : undefined;
  if (pub) {
    // Subdomain đang chỉ còn Đăng bài: trang giới thiệu gọn, không nhắc dashboard, mẫu, nguồn dữ liệu, bảng giá.
    return (
      <main className={css.page} data-vertical={id}>
        <header className={css.top}>
          <Link href="/apps" prefetch={false}><Brand size={26} tone="strong" /></Link>
          <span className={css.spacer} />
          <LangSwitch compact />
          {signedIn ? <Link className={css.cta} href="/publish">Đăng bài</Link> : <Link className={css.cta} href="/login">Đăng nhập</Link>}
        </header>
        <div className={css.wrap}>
          <section className={css.hero}>
            <span className={css.badge}>
              <span className={css.badgeIcon}><AppIcon id={id} c={v.accent} /></span>
              {v.name}
            </span>
            <h1>{pub.headline}</h1>
            <p>{pub.lead}</p>
            <div className={css.heroActions}>
              <Link className={css.cta} href={signedIn ? "/publish" : "/login"}>{signedIn ? "Mở trang Đăng bài" : "Bắt đầu miễn phí"}</Link>
            </div>
          </section>
          <section className={css.section} aria-labelledby="feat-h">
            <h2 id="feat-h">Bạn nhận được gì</h2>
            <div className={css.features}>
              {pub.features.map((f) => (
                <div key={f.title} className={css.feature}><h3>{f.title}</h3><p>{f.body}</p></div>
              ))}
            </div>
          </section>
          <section className={css.section} aria-labelledby="steps-h">
            <h2 id="steps-h">Bắt đầu trong 3 bước</h2>
            <div className={css.steps}>
              {pub.steps.map((s, i) => (
                <div key={s.title} className={css.step}><div className={css.stepNo}>{i + 1}</div><h3>{s.title}</h3><p>{s.body}</p></div>
              ))}
            </div>
          </section>
          <footer className={css.foot}>
            <Link href="/privacy">Quyền riêng tư</Link>
            <Link href="/terms">Điều khoản</Link>
          </footer>
        </div>
      </main>
    );
  }
  const templates = templatesOfVertical(id);
  const start = signedIn ? "/sources" : "/login";

  return (
    <main className={css.page} data-vertical={id}>
      <header className={css.top}>
        <Link href="/apps" prefetch={false}><Brand size={26} tone="strong" /></Link>
        <span className={css.spacer} />
        <LangSwitch compact />
        <Link className={css.ghost} href="/apps" prefetch={false}>Tất cả ứng dụng</Link>
        {signedIn ? <Link className={css.cta} href="/dashboards">Dashboard của bạn</Link> : <Link className={css.cta} href="/login">Đăng nhập</Link>}
      </header>

      <div className={css.wrap}>
        <section className={css.hero}>
          <span className={css.badge}>
            <span className={css.badgeIcon}><AppIcon id={id} c={v.accent} /></span>
            {v.name}
          </span>
          <h1>{copy.headline}</h1>
          <p>{copy.lead}</p>
          <div className={css.heroActions}>
            <Link className={css.cta} href={start}>{signedIn ? "Tải dữ liệu của bạn" : "Bắt đầu miễn phí"}</Link>
            {templates[0] && <a className={css.ghost} href={`/api/templates/${templates[0].template.id}/sample`}>Tải file Excel mẫu</a>}
          </div>
        </section>

        <section className={css.section} aria-labelledby="feat-h">
          <h2 id="feat-h">Bạn nhận được gì</h2>
          <p className={css.sub}>Những việc Cerno làm giúp bạn, dựa trên chính số liệu bạn tải lên.</p>
          <div className={css.features}>
            {copy.features.map((f) => (
              <div key={f.title} className={css.feature}><h3>{f.title}</h3><p>{f.body}</p></div>
            ))}
          </div>
        </section>

        <section className={css.section} aria-labelledby="steps-h">
          <h2 id="steps-h">Bắt đầu trong 3 bước</h2>
          <p className={css.sub}>Không cần cài đặt hay viết công thức.</p>
          <div className={css.steps}>
            <div className={css.step}><div className={css.stepNo}>1</div><h3>Tải file mẫu</h3><p>Mở file Excel mẫu, thay các dòng ví dụ bằng số liệu của bạn. Tên cột đã đặt sẵn để Cerno tự nhận.</p></div>
            <div className={css.step}><div className={css.stepNo}>2</div><h3>Tải dữ liệu lên</h3><p>Vào Nguồn dữ liệu, bấm Tải file dữ liệu và chọn file Excel hoặc CSV. Xem trước các cột rồi lưu.</p></div>
            <div className={css.step}><div className={css.stepNo}>3</div><h3>Chọn mẫu dashboard</h3><p>Chọn mẫu bên dưới, Cerno tự ghép cột và tạo dashboard để bạn chỉnh tiếp, chia sẻ hoặc đặt báo cáo định kỳ.</p></div>
          </div>
        </section>

        <section className={css.section} aria-labelledby="tpl-h">
          <h2 id="tpl-h">Mẫu dashboard</h2>
          <p className={css.sub}>Xem thử dashboard chạy thật trên dữ liệu mẫu trước khi dùng.</p>
          <div className={css.templates}>
            {templates.map((e) => (
              <article key={e.template.id} className={css.tpl}>
                {e.previewImage && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className={css.tplImg} src={e.previewImage} alt="" loading="lazy" />
                )}
                <div className={css.tplBody}>
                  <h3>{e.template.name}</h3>
                  <p>{e.template.description}</p>
                  <div className={css.tplLinks}>
                    <a href={`/template-preview/${e.template.id}`} target="_blank" rel="noopener">Xem thử</a>
                    <a href={`/api/templates/${e.template.id}/sample`}>File Excel mẫu</a>
                    <a href={`/api/templates/${e.template.id}/sample?format=csv`}>CSV</a>
                    <Link className={css.use} href={signedIn ? `/templates?use=${e.template.id}` : "/login"}>Dùng mẫu này</Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        {copy.extra && (
          <section className={css.section}>
            <div className={css.extra}>
              <div>
                <h3>{copy.extra.title}</h3>
                <p>{copy.extra.body}</p>
              </div>
              <Link className={css.cta} href={signedIn ? copy.extra.href : "/login"}>{copy.extra.cta}</Link>
            </div>
          </section>
        )}

        <section className={css.section} aria-labelledby="src-h">
          <h2 id="src-h">Dữ liệu lấy từ đâu</h2>
          <p className={css.sub}>Xuất báo cáo từ công cụ bạn đang dùng rồi tải lên.</p>
          <div className={css.sources}>
            {copy.sources.map((s) => (
              <div key={s.name} className={css.src}><b>{s.name}</b><span>{s.what}</span></div>
            ))}
          </div>
          <p className={css.tip}>{copy.tip}</p>
        </section>

        <section className={css.section} aria-labelledby="plan-h">
          <h2 id="plan-h">Miễn phí để bắt đầu</h2>
          <p className={css.sub}>Dùng thử không cần thẻ. Cần thêm thì nâng cấp, một giá cố định cho cả cửa hàng.</p>
          <div className={css.plans}>
            <div className={css.plan}>
              <h3>Miễn phí</h3>
              <p className={css.planPrice}>0 đồng</p>
              <ul>
                <li>Dashboard, mẫu và nhận định theo dữ liệu của bạn</li>
                <li>Báo cáo email hằng tuần cho {PLAN_LIMITS.free.reportSubscriptions} người</li>
                <li>{PLAN_LIMITS.free.alertRules} cảnh báo cơ bản</li>
                <li>Hỏi AI trên dữ liệu của bạn</li>
              </ul>
            </div>
            <div className={`${css.plan} ${css.planPaid}`}>
              <h3>Trả phí</h3>
              <p className={css.planPrice}>{`${PLAN_PRICE.paidMonthlyVnd.toLocaleString("vi-VN")} đồng`}<span> / tháng</span></p>
              <ul>
                <li>Báo cáo hằng ngày, tuần, tháng cho {PLAN_LIMITS.paid.reportSubscriptions} người nhận</li>
                <li>AI viết phân tích riêng cho từng người nhận</li>
                <li>Đủ 5 loại cảnh báo, {PLAN_LIMITS.paid.alertRules} cảnh báo mỗi dashboard</li>
                <li>Hạn mức cao hơn và hỗ trợ ưu tiên (sắp áp dụng)</li>
              </ul>
            </div>
          </div>
          <p className={css.tip}>Chưa có thanh toán trực tuyến: liên hệ để được nâng cấp. <Link href="/upgrade" prefetch={false}>Xem so sánh chi tiết</Link></p>
        </section>

        <footer className={css.foot}>
          <Link href="/privacy">Quyền riêng tư</Link>
          <Link href="/terms">Điều khoản</Link>
          <Link href="/guide">Hướng dẫn sử dụng</Link>
          <Link href="/upgrade">Bảng giá</Link>
        </footer>
      </div>
    </main>
  );
}
