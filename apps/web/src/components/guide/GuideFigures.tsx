import type { ReactNode } from "react";
import { AppIcon } from "@/components/apps/AppIcons";
import appCss from "@/components/apps/apps.module.css";
import vh from "@/components/verticals/vertical-home.module.css";
import { Brand } from "@/components/Brand";
import { getTemplateEntry } from "@/content/templates";
import { appTiles } from "@/lib/verticals/tiles";
import { YT_COLUMNS } from "@/lib/youtube/api";
import { matchColumns } from "@dashboard/schema";
import g from "./guide.module.css";

/**
 * Các hình hướng dẫn sử dụng (dựng từ chính CSS, dữ liệu mẫu và danh sách ứng dụng thật của app, không phải ảnh vẽ tay).
 * Trang /guide/figures hiển thị chúng; `scripts/shoot-guide.mjs` chụp từng hình (id `fig-*`) thành ảnh PNG cho /guide và docs/guide.
 * Chỉ tiếng Việt (tài liệu hướng dẫn), nên nằm trong IGNORE_FILES của test độ phủ i18n.
 */

const Pin = ({ n, style }: { n: number; style: React.CSSProperties }) => <span className={g.pin} style={style}>{n}</span>;

function Fig({ id, step, title, sub, children, legend, hint }: { id: string; step: string; title: string; sub?: string; children: ReactNode; legend?: string[]; hint?: string }) {
  return (
    <figure id={id} className={g.fig} style={{ margin: 0 }}>
      <div className={g.ribbon}>
        <span className={g.badge}>{step}</span>
        <div>
          <h2>{title}</h2>
          {sub && <p>{sub}</p>}
        </div>
      </div>
      {children}
      {legend && (
        <ol className={g.legend}>
          {legend.map((t, i) => (
            <li key={i}><b className={g.n}>{i + 1}</b><span>{t}</span></li>
          ))}
        </ol>
      )}
      {hint && <p className={g.hint}>{hint}</p>}
    </figure>
  );
}

function Frame({ url, children, style }: { url: string; children: ReactNode; style?: React.CSSProperties }) {
  return (
    <div className={g.frame} style={style}>
      <div className={g.bar}><i className={g.dot} /><i className={g.dot} /><i className={g.dot} /><span className={g.url}>{url}</span></div>
      {children}
    </div>
  );
}

const nf = new Intl.NumberFormat("vi-VN");

/** Bảng kiểu Excel từ dòng mẫu thật của một mẫu dashboard. */
function ExcelMock({ templateId, cols = 6, rows = 6, pinStyle }: { templateId: string; cols?: number; rows?: number; pinStyle?: React.CSSProperties }) {
  const t = getTemplateEntry(templateId)!.template;
  const slots = t.slots.slice(0, cols);
  return (
    <Frame url={`cerno-mau-${t.id}.xlsx`}>
      <table className={g.xl}>
        <thead>
          <tr><th className={g.rowno} />{slots.map((_, i) => <th key={i} className={g.col}>{String.fromCharCode(65 + i)}</th>)}<th className={g.col} style={{ minWidth: 64 }}>{String.fromCharCode(65 + slots.length)}</th></tr>
          <tr className={g.head}><th className={g.rowno}>1</th>{slots.map((s) => <th key={s.key} className="h">{s.label}</th>)}<th className="h" /></tr>
        </thead>
        <tbody>
          {t.sampleRows.slice(0, rows).map((r, i) => (
            <tr key={i}>
              <td className={g.rowno}>{i + 2}</td>
              {slots.map((s) => {
                const v = r[s.key];
                return <td key={s.key} className={typeof v === "number" ? g.num : undefined}>{typeof v === "number" ? nf.format(v) : String(v ?? "")}</td>;
              })}
              <td style={{ position: "relative", minWidth: 64 }}>{i === 0 && pinStyle && <Pin n={2} style={pinStyle} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className={g.xlTabs}><span className={g.on}>Dữ liệu</span><span>Hướng dẫn</span></div>
    </Frame>
  );
}

export function FigOverview() {
  const steps = [
    { icon: "social" as const, c: "#db2777", t: "Chọn ứng dụng", d: "Đăng nhập Google, chọn Bán hàng, Quảng cáo, Mạng xã hội hoặc Website." },
    { icon: "digital" as const, c: "#0891b2", t: "Tải file mẫu", d: "Mở file Excel mẫu, thay dòng ví dụ bằng số liệu của bạn." },
    { icon: "ad" as const, c: "#2563eb", t: "Tải dữ liệu lên", d: "Nguồn dữ liệu > Tải file dữ liệu. Xem trước cột rồi Lưu." },
    { icon: "dashboard" as const, c: "#6d5efc", t: "Chọn mẫu dashboard", d: "Cerno tự ghép cột và tạo dashboard cho bạn." },
    { icon: "ai" as const, c: "#6d5efc", t: "Xem, chia sẻ, báo cáo", d: "Lọc, chia sẻ link, đặt báo cáo email, hỏi AI." },
  ];
  return (
    <Fig id="fig-00-tong-quan" step="TỔNG QUAN" title="Dùng Cerno trong 5 bước" sub="Từ file Excel của bạn đến dashboard chạy thật, không cần viết công thức.">
      <div className={g.flow} style={{ marginTop: 18 }}>
        {steps.map((s, i) => (
          <div key={s.t} className={g.flowCard}>
            <span className={g.no}>{i + 1}</span>
            <div className={g.ic}><AppIcon id={s.icon} c={s.c} /></div>
            <h4>{s.t}</h4>
            <p>{s.d}</p>
            {i < steps.length - 1 && <span className={g.arrow}>›</span>}
          </div>
        ))}
      </div>
      <p className={g.hint} style={{ marginTop: 24 }}>Một tài khoản dùng chung cho mọi ứng dụng. Đăng nhập một lần ở cerno.cloud là vào được ecom, ad, social và digital.</p>
    </Fig>
  );
}

export function FigLauncher() {
  const tiles = appTiles();
  return (
    <Fig id="fig-01-chon-ung-dung" step="BƯỚC 1" title="Đăng nhập và chọn ứng dụng" sub="Sau khi đăng nhập bằng Google, bạn thấy bảng ứng dụng. Bấm vào ô bạn cần." legend={["Mỗi ô là một ứng dụng riêng (một subdomain), cùng một tài khoản.", "Nút lưới 9 chấm ở thanh trên của mọi trang mở lại bảng này."]}>
      <Frame url="cerno.cloud/apps">
        <div className={g.body} style={{ position: "relative", background: "#f4f5fa" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
            <Brand size={26} tone="strong" />
            <span style={{ flex: 1 }} />
            <span style={{ display: "inline-grid", placeItems: "center", width: 36, height: 36, borderRadius: 10, background: "#fff", border: "1px solid rgba(20,22,43,.15)" }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="#5d6782" aria-hidden>{[5, 12, 19].flatMap((x) => [5, 12, 19].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.9" />))}</svg>
            </span>
          </div>
          <h3 style={{ margin: "0 0 4px", fontSize: 22 }}>Ứng dụng của bạn</h3>
          <p style={{ margin: "0 0 14px", color: "#5d6782", fontSize: 14 }}>Chọn một ứng dụng để bắt đầu. Cùng một tài khoản và một nguồn dữ liệu cho tất cả.</p>
          <div className={appCss.panel} style={{ padding: 22 }}>
            <div className={appCss.grid}>
              {tiles.map((t) => (
                <div key={t.id} className={appCss.tile}>
                  <span className={appCss.icon}><AppIcon id={t.id} c={t.accent} /></span>
                  <span className={appCss.name}>{t.name}</span>
                  <span className={appCss.blurb}>{t.blurb}</span>
                  {t.id === "social" && <Pin n={1} style={{ right: 60, top: -6 }} />}
                </div>
              ))}
            </div>
          </div>
          <Pin n={2} style={{ right: 70, top: 14 }} />
        </div>
      </Frame>
    </Fig>
  );
}

export function FigSample() {
  const t = getTemplateEntry("quang-cao-da-nen-tang")!;
  return (
    <Fig id="fig-02-file-mau" step="BƯỚC 2" title="Tải file Excel mẫu" sub="Mỗi mẫu dashboard có sẵn một file Excel với đúng tên cột. Tải về, thay dòng ví dụ bằng số liệu của bạn." legend={["Ở trang chủ của ứng dụng, chọn mẫu và bấm File Excel mẫu (hoặc CSV).", "Mở file: giữ nguyên dòng tiêu đề, xóa dòng ví dụ rồi dán dữ liệu của bạn. Sheet Hướng dẫn giải thích từng cột."]}>
      <div className={`${g.row} ${g.row2}`}>
        <Frame url="ad.cerno.cloud">
          <div className={vh.tpl} style={{ border: 0, boxShadow: "none", position: "relative" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className={vh.tplImg} src={t.previewImage} alt="" />
            <div className={vh.tplBody}>
              <h3>{t.template.name}</h3>
              <p>{t.template.description}</p>
              <div className={vh.tplLinks} style={{ marginBottom: 16 }}>
                <a>Xem thử</a>
                <a className={g.ring} style={{ padding: "5px 8px", position: "relative" }}>File Excel mẫu<Pin n={1} style={{ left: "50%", bottom: -20, marginLeft: -15 }} /></a>
                <a>CSV</a>
                <a className={vh.use}>Dùng mẫu này</a>
              </div>
            </div>
          </div>
        </Frame>
        <div style={{ position: "relative" }}>
          <ExcelMock templateId="quang-cao-da-nen-tang" cols={4} rows={7} pinStyle={{ left: "50%", top: "50%", marginLeft: -15, marginTop: -15 }} />
        </div>
      </div>
    </Fig>
  );
}

export function FigUpload() {
  const t = getTemplateEntry("quang-cao-da-nen-tang")!.template;
  const slots = t.slots.slice(0, 6);
  const typeOf = (s: (typeof slots)[number]) => (s.type === "date" ? "Ngày" : s.type === "number" ? "Số" : "Chữ");
  return (
    <Fig id="fig-03-tai-du-lieu" step="BƯỚC 3" title="Tải dữ liệu lên Cerno" sub="Vào Nguồn dữ liệu, bấm Tải file dữ liệu. Cerno nhận diện kiểu cột và cho bạn xem trước, chưa lưu gì cho tới khi bạn bấm Lưu." legend={["Trang Nguồn dữ liệu > thẻ File CSV/Excel bất kỳ > Tải file dữ liệu.", "Kiểm tra Cerno nhận đúng kiểu cột: Ngày, Số hay Chữ.", "Bấm Lưu dữ liệu. Muốn cập nhật sau này, dùng nút Thay bằng file mới."]}>
      <div className={`${g.row} ${g.row21}`}>
        <Frame url="cerno.cloud/sources">
          <div className={g.body} style={{ background: "#f4f5fa", position: "relative", minHeight: 300 }}>
            <h3 style={{ margin: "0 0 10px", fontSize: 18 }}>Thêm nguồn mới</h3>
            <div className={g.card}>
              <span className={g.chip}>Tải thủ công</span>
              <h4 style={{ marginTop: 8 }}>File CSV/Excel bất kỳ</h4>
              <p>Dùng cho dữ liệu quảng cáo, mạng xã hội, website... Dòng đầu là tên cột.</p>
              <span className={g.btn} style={{ display: "inline-block" }}>Tải file dữ liệu<Pin n={1} style={{ right: -12, top: -14 }} /></span>
            </div>
          </div>
        </Frame>
        <div className={g.dlg}>
          <h3>Tải file dữ liệu</h3>
          <p style={{ marginBottom: 6 }}><b style={{ color: "#14162b" }}>{`cerno-mau-${t.id}.xlsx`}</b></p>
          <div className={g.field}><span>Tên nguồn</span><div className={g.input}>Quảng cáo tháng 10</div></div>
          <p style={{ margin: "4px 0" }}><b style={{ color: "#14162b" }}>120 dòng, 8 cột</b></p>
          <div style={{ position: "relative" }}>
            <table className={g.types}>
              <thead><tr>{slots.map((s) => <th key={s.key}>{s.label}<small>{typeOf(s)}</small></th>)}</tr></thead>
              <tbody>{t.sampleRows.slice(0, 2).map((r, i) => <tr key={i}>{slots.map((s) => <td key={s.key}>{typeof r[s.key] === "number" ? nf.format(r[s.key] as number) : String(r[s.key] ?? "")}</td>)}</tr>)}</tbody>
            </table>
            <Pin n={2} style={{ right: -6, top: -14 }} />
          </div>
          <div className={g.btns} style={{ position: "relative" }}>
            <span className={g.btn}>Hủy</span><span className={`${g.btn} ${g.primary}`}>Lưu dữ liệu<Pin n={3} style={{ right: -12, top: -14 }} /></span>
          </div>
        </div>
      </div>
    </Fig>
  );
}

export function FigTemplate() {
  const t = getTemplateEntry("quang-cao-da-nen-tang")!.template;
  return (
    <Fig id="fig-04-chon-mau" step="BƯỚC 4" title="Chọn mẫu dashboard, Cerno tự ghép cột" sub="Chọn mẫu, chọn nguồn vừa tải. Các cột đã được tự khớp, bạn chỉ cần kiểm tra và bấm Tạo dashboard." legend={["Chọn nguồn dữ liệu bạn vừa tải lên.", "Mỗi vai của mẫu được khớp với một cột của file (dấu ✓). Cột nào chưa khớp thì chọn tay hoặc để AI gợi ý.", "Bấm Tạo dashboard: Cerno mở dashboard để bạn chỉnh tiếp."]}>
      <div className={g.dlg} style={{ maxWidth: 760, margin: "0 auto", position: "relative" }}>
        <h3>{`Dùng mẫu: ${t.name}`}</h3>
        <div className={g.field}><span>Nguồn dữ liệu</span><div className={g.input} style={{ position: "relative" }}>Quảng cáo tháng 10 (file tải lên)<span>▾</span><Pin n={1} style={{ right: -14, top: -14 }} /></div></div>
        <div style={{ position: "relative", marginTop: 10 }}>
          {t.slots.slice(0, 7).map((s) => (
            <div key={s.key} className={g.field} style={{ margin: "6px 0" }}>
              <span>{s.label}{s.required ? " *" : ""}</span>
              <div className={`${g.input} ${g.ok}`}>{s.label}<b className={g.tick}>✓ tự khớp</b>{s.key === "ngay" && <Pin n={2} style={{ right: -14, top: -14 }} />}</div>
            </div>
          ))}
        </div>
        <div className={g.btns} style={{ position: "relative" }}>
          <span className={g.btn}>Hủy</span><span className={`${g.btn} ${g.primary}`}>Tạo dashboard<Pin n={3} style={{ right: -12, top: -14 }} /></span>
        </div>
      </div>
    </Fig>
  );
}

export function FigDashboard({ id, step, title, sub, image, url, legend, filterLeft }: { id: string; step: string; title: string; sub: string; image: string; url: string; legend: string[]; filterLeft: number }) {
  return (
    <Fig id={id} step={step} title={title} sub={sub} legend={legend}>
      <Frame url={url} style={{ position: "relative" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={g.shot} src={image} alt="" />
        <Pin n={1} style={{ left: filterLeft, top: 70 }} />
        <Pin n={2} style={{ left: 250, top: 106 }} />
        <Pin n={3} style={{ left: 1010, top: 208 }} />
      </Frame>
    </Fig>
  );
}

export function FigYoutube() {
  const t = getTemplateEntry("youtube-kenh")!.template;
  const m = matchColumns(t.slots, YT_COLUMNS);
  return (
    <Fig id="fig-06-ket-noi-youtube" step="MẠNG XÃ HỘI" title="Kết nối kênh YouTube bằng link" sub="Không cần file: dán link kênh, Cerno lấy số liệu công khai của các video và tự cập nhật mỗi ngày." legend={["Nguồn dữ liệu > Kênh YouTube (công khai) > Kết nối kênh YouTube, rồi dán link dạng youtube.com/@tenkenh.", "Bấm Kết nối. Cerno báo số video đã lấy.", "Vào Mẫu dashboard, chọn Kênh YouTube: các cột đã tự khớp, tạo dashboard ngay."]} hint="Cerno chỉ đọc thông tin công khai của kênh (lượt xem, thích, bình luận, thời lượng), không truy cập tài khoản YouTube của bạn.">
      <div className={`${g.row} ${g.row2}`}>
        <div className={g.dlg}>
          <h3>Kết nối kênh YouTube</h3>
          <p>Dán link kênh, ví dụ youtube.com/@tenkenh. Cerno chỉ đọc số liệu công khai của kênh.</p>
          <div className={g.input} style={{ position: "relative" }}>youtube.com/@tenkenh<Pin n={1} style={{ right: -14, top: -16 }} /></div>
          <div className={g.btns} style={{ position: "relative" }}>
            <span className={g.btn}>Hủy</span><span className={`${g.btn} ${g.primary}`}>Kết nối<Pin n={2} style={{ right: -12, top: -14 }} /></span>
          </div>
        </div>
        <div className={g.dlg} style={{ position: "relative" }}>
          <h3>Đã kết nối</h3>
          <p>Đã kết nối kênh "Kênh của bạn" với 120 video. Các cột khớp mẫu Kênh YouTube:</p>
          {t.slots.filter((s) => m.mapping[s.key]).map((s) => (
            <div key={s.key} className={g.field} style={{ margin: "4px 0" }}><span style={{ width: 130 }}>{s.label}</span><div className={`${g.input} ${g.ok}`} style={{ padding: "5px 10px" }}>{m.mapping[s.key]}<b className={g.tick}>✓</b></div></div>
          ))}
          <Pin n={3} style={{ left: -14, top: -14 }} />
        </div>
      </div>
    </Fig>
  );
}

export function FigShare() {
  return (
    <Fig id="fig-07-chia-se-bao-cao" step="BƯỚC 5" title="Chia sẻ, đặt báo cáo và cảnh báo" sub="Dashboard xong rồi, đưa nó tới đúng người, đúng lúc." legend={["Chia sẻ: link chỉ xem (không cần đăng nhập), mời theo email, hoặc nhúng vào website của bạn.", "Báo cáo định kỳ: Cerno gửi email tóm tắt hằng ngày, tuần hoặc tháng, kèm biểu đồ.", "Cảnh báo: báo ngay khi chi phí vượt ngưỡng hoặc số liệu bất thường."]} hint="Các nút Chia sẻ và Thông báo nằm ở thanh trên của editor; trang Cảnh báo và Báo cáo định kỳ ở menu trái cũng cài đặt được ngay.">
      <div className={g.shareGrid}>
        <div className={g.card}>
          <h4>Chia sẻ</h4>
          <p>Bật link xem công khai, mời người khác bằng email hoặc nhúng iframe.</p>
          <div className={g.toggle}><span className={g.sw} />Link xem đang bật</div>
          <div className={g.code} style={{ marginTop: 10 }}>cerno.cloud/view/aB3x…9k</div>
          <Pin n={1} style={{ left: -12, top: -12 }} />
        </div>
        <div className={g.card}>
          <h4>Báo cáo định kỳ</h4>
          <p>Gửi tới email của bạn hoặc đồng nghiệp, kèm nhận xét ngắn của AI.</p>
          <div className={g.field} style={{ margin: "6px 0" }}><span style={{ width: 90 }}>Tần suất</span><div className={g.input}>Hằng tuần, thứ Hai<span>▾</span></div></div>
          <div className={g.field} style={{ margin: "6px 0" }}><span style={{ width: 90 }}>Người nhận</span><div className={g.input}>ban@congty.com</div></div>
          <Pin n={2} style={{ left: -12, top: -12 }} />
        </div>
        <div className={g.card}>
          <h4>Cảnh báo</h4>
          <p>Mô tả bằng lời, ví dụ "báo tôi khi CPA vượt 120.000đ".</p>
          <div className={g.input} style={{ marginBottom: 8 }}>Báo khi CPA lớn hơn 120.000</div>
          <div className={g.toggle}><span className={g.sw} />Gửi email khi vượt ngưỡng</div>
          <Pin n={3} style={{ left: -12, top: -12 }} />
        </div>
      </div>
    </Fig>
  );
}
