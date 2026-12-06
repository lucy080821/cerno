"use client";

import Link from "next/link";
import { REASON_LABEL } from "./reasons";
import { compact, count, pct, signed, vnd } from "./format";
import { Card, ErrorBox, FeeEstimateNote, Kpi, Loading, MissingCostNote, ShipEstimateNote, autoCategoryCount } from "./Shared";
import { todoText } from "./TodosView";
import { useProfitSummary } from "./useProfit";
import { EmptyPeriod, PeriodBar } from "./PeriodBar";
import { isFiltering } from "@/lib/profit/period";
import { usePeriod } from "@/lib/profit/period-store";
import { topProducts, verdictOf, type Verdict } from "@/lib/profit/overview";
import type { ProductProfit, ProfitSummary } from "@/lib/profit/order-profit";
import styles from "./profit.module.css";

const LINKS = [
  { href: "/orders", title: "Đơn hàng", desc: "Lãi của từng đơn, đơn nào lỗ và vì sao." },
  { href: "/products", title: "Sản phẩm và giá vốn", desc: "Nhập giá vốn để tính đúng lãi mọi đơn." },
  { href: "/dashboards", title: "Dashboard", desc: "Tự thiết kế báo cáo từ dữ liệu của bạn." },
  { href: "/sources", title: "Nguồn dữ liệu", desc: "Tải file đơn hàng hoặc nối Google Sheets." },
];

/** Kết luận một dòng về tình hình kinh doanh trong kỳ, đổi màu theo mức độ. */
function Verdict({ s, level }: { s: ProfitSummary; level: Verdict }) {
  if (level === "loss") {
    return (
      <div className={`${styles.verdict} ${styles.verdictBad}`} role="status">
        <b>Đang lỗ trong kỳ này.</b>{" "}
        {`Lãi thật ${compact(s.profit)}. ${count(s.loss)} đơn lỗ đang mất ${compact(-s.lossAmount)}.`}
      </div>
    );
  }
  if (level === "thin") {
    return (
      <div className={`${styles.verdict} ${styles.verdictWarn}`} role="status">
        <b>Lãi mỏng.</b>{" "}
        {`Biên lãi chỉ ${pct(s.margin)}. Chi phí tăng nhẹ là có thể lỗ, nên xem lại giá vốn và quảng cáo.`}
      </div>
    );
  }
  return (
    <div className={`${styles.verdict} ${styles.verdictGood}`} role="status">
      <b>Đang có lãi.</b>{" "}
      {`Lãi thật ${compact(s.profit)}, biên lãi ${pct(s.margin)}.${s.loss > 0 ? ` Còn ${count(s.loss)} đơn lỗ cần xem.` : ""}`}
    </div>
  );
}

/** Bảng chỉ số chính của kỳ: số liệu thuần, không vẽ biểu đồ. */
function Indicators({ s }: { s: ProfitSummary }) {
  const onRevenue = (v: number) => (s.revenue > 0 ? pct(v / s.revenue) : "—");
  const rated = s.products.filter((p) => p.profit !== null && p.orders > 0);
  const profitableCount = rated.filter((p) => (p.profit ?? 0) > 0).length;
  const rows = [
    { label: "Lãi trung bình mỗi đơn", value: s.avgProfit === null ? "—" : vnd(s.avgProfit), note: "Lãi thật chia cho số đơn tính được" },
    { label: "Biên lãi", value: pct(s.margin), note: "Lãi chia cho doanh thu của các đơn đã tính lãi" },
    { label: "Giá trị đơn trung bình", value: s.orders > 0 ? vnd(s.allRevenue / s.orders) : "—", note: "Doanh thu thực chia cho tổng số đơn" },
    { label: "Giá vốn trên doanh thu", value: onRevenue(s.cost), note: "Trên mỗi 100 đồng doanh thu thực" },
    { label: "Phí sàn trên doanh thu", value: onRevenue(s.fee), note: "Trên mỗi 100 đồng doanh thu thực" },
    { label: "Quảng cáo trên doanh thu", value: onRevenue(s.adCost), note: "Trên mỗi 100 đồng doanh thu thực" },
    { label: "Tỷ lệ đơn hoàn và hủy", value: s.orders > 0 ? pct((s.returned + s.cancelled) / s.orders) : "—", note: "Đơn hoàn trả và đơn hủy trên tổng số đơn" },
    { label: "Tỷ lệ đơn lỗ", value: s.orders > 0 ? pct(s.loss / s.orders) : "—", note: "Đơn có lãi âm trên tổng số đơn" },
    { label: "Sản phẩm có lãi", value: `${count(profitableCount)} / ${count(rated.length)}`, note: "Sản phẩm đã đủ giá vốn để tính lãi" },
    { label: "Mất vì đơn hoàn và hủy", value: compact(s.returnLoss + s.cancelLoss), note: "Phí, quảng cáo và ship của đơn hoàn và hủy" },
  ];
  return (
    <table className={styles.table}>
      <thead><tr><th>Chỉ số</th><th className={styles.r}>Giá trị</th><th>Ghi chú</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.label}>
            <td>{r.label}</td>
            <td className={styles.r}><b>{r.value}</b></td>
            <td className={styles.small}>{r.note}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Bảng nguyên nhân đơn lỗ (thay cho biểu đồ thanh). */
function ReasonTable({ s }: { s: ProfitSummary }) {
  if (s.reasons.length === 0) return <p className={styles.small}>Không có đơn lỗ nào trong kỳ.</p>;
  return (
    <table className={styles.table}>
      <thead><tr><th>Nguyên nhân</th><th className={styles.r}>Đơn</th><th className={styles.r}>Mất</th></tr></thead>
      <tbody>
        {s.reasons.map((r) => (
          <tr key={r.reason}>
            <td>{REASON_LABEL[r.reason]}</td>
            <td className={styles.r}>{count(r.orders)}</td>
            <td className={`${styles.r} ${styles.neg}`}>{compact(-r.amount)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ProductList({ items, tone }: { items: ProductProfit[]; tone: "up" | "down" }) {
  if (items.length === 0) return <p className={styles.small}>{tone === "up" ? "Chưa có sản phẩm nào có lãi rõ." : "Không có sản phẩm nào đang lỗ."}</p>;
  return (
    <ul className={styles.plainList}>
      {items.map((p) => (
        <li key={p.key}>
          <span className={styles.plainName}>{p.name}</span>
          <b className={tone === "up" ? styles.pos : styles.neg}>{signed(p.profit ?? 0)}</b>
          <span className={styles.small}>{count(p.orders)} đơn</span>
        </li>
      ))}
    </ul>
  );
}

/** Trang Tổng quan: kết luận tình hình, các con số chính, bảng chỉ số, việc nên làm và sản phẩm nổi bật (không có biểu đồ). */
export function OverviewView() {
  const { data, error, loading, reload } = useProfitSummary();
  const [period] = usePeriod();
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorBox message={error} retry={reload} />;
  if (!data) return null;
  const s = data.summary;

  return (
    <div className={styles.stack}>
      {data.source && <PeriodBar dataMin={data.dataRange?.min} dataMax={data.dataRange?.max} />}
      {data.source && s && s.orders === 0 && isFiltering(period) ? (
        <EmptyPeriod />
      ) : !data.source || !s || s.orders === 0 ? (
        <div className={styles.empty}>
          <b style={{ color: "var(--text)", fontSize: "1.05rem" }}>Bắt đầu bằng dữ liệu đơn hàng</b>
          <span>Tải file đơn hàng Excel/CSV từ Shopee, TikTok Shop hoặc sổ bán hàng. Cerno tính lãi thật của từng đơn sau phí sàn, giá vốn và quảng cáo.</span>
          <Link href="/sources" className={`${styles.btn} ${styles.primary}`}>Tải file đơn hàng</Link>
        </div>
      ) : (
        <>
          <MissingCostNote missing={s.missingCost} total={s.orders} />
          <FeeEstimateNote count={s.feeEstimated} auto={autoCategoryCount(data.fees)} />
          <ShipEstimateNote count={s.shipEstimated} />

          <Verdict s={s} level={verdictOf(s)} />

          <div className={styles.kpis}>
            <Kpi label="Lãi thật" value={compact(s.profit)} tone={s.profit < 0 ? "neg" : "pos"} note={`Biên lãi ${pct(s.margin)}`} />
            <Kpi label="Doanh thu thực" value={compact(s.revenue)} note={s.dateMin && s.dateMax ? `${s.dateMin} → ${s.dateMax}` : undefined} />
            <Kpi label="Tổng số đơn" value={count(s.orders)} note={`${count(s.cancelled + s.returned)} đơn hoàn và hủy`} />
            <Kpi label="Đơn đang lỗ" value={count(s.loss)} tone={s.loss ? "neg" : undefined} note={`Mất ${compact(-s.lossAmount)}`} />
          </div>

          <div className={styles.grid2}>
            <Card title="Chỉ số chính" aside={<Link href="/profit">Xem lãi lỗ</Link>}><Indicators s={s} /></Card>
            <Card title="Vì sao đơn lỗ" aside={s.loss > 0 ? `${count(s.loss)} đơn lỗ` : undefined}><ReasonTable s={s} /></Card>
          </div>

          <div className={styles.grid2}>
            <Card title="Việc nên làm trước" aside={<Link href="/todos">Xem tất cả</Link>}>
              {(data.todos ?? []).length === 0 ? (
                <p className={styles.small}>Chưa có việc gì cần làm.</p>
              ) : (
                (data.todos ?? []).slice(0, 3).map((t) => {
                  const x = todoText(t);
                  return (
                    <div key={t.id} className={styles.todoRow}>
                      <div>
                        <b>{x.title}</b>
                        {x.impact && <div className={styles.small}>{x.impact}</div>}
                      </div>
                      <Link href={t.href} className={styles.btn}>{x.action}</Link>
                    </div>
                  );
                })
              )}
            </Card>
            <Card title="Sản phẩm nổi bật" aside={<Link href="/products">Xem sản phẩm</Link>}>
              {(() => {
                const { up, down } = topProducts(s.products, 3);
                return (
                  <div className={styles.twoLists}>
                    <div>
                      <h4 className={styles.subhead}>Kéo lãi</h4>
                      <ProductList items={up} tone="up" />
                    </div>
                    <div>
                      <h4 className={styles.subhead}>Kéo lỗ</h4>
                      <ProductList items={down} tone="down" />
                    </div>
                  </div>
                );
              })()}
            </Card>
          </div>

          <div>
          <Card title="Kênh bán" aside={<Link href="/profit">Tỷ lệ đơn lỗ</Link>}>
            {s.channels.length === 0 ? (
              <p className={styles.small}>Chưa có kênh nào.</p>
            ) : (
              <table className={styles.table}>
                <thead><tr><th>Kênh</th><th className={styles.r}>Đơn</th><th className={styles.r}>Lãi</th><th className={styles.r}>Lãi mỗi đơn</th><th className={styles.r}>Tỷ lệ đơn lỗ</th></tr></thead>
                <tbody>
                  {s.channels.map((c) => (
                    <tr key={c.channel}>
                      <td>{c.channel}</td>
                      <td className={styles.r}>{count(c.orders)}</td>
                      <td className={`${styles.r} ${c.profit < 0 ? styles.neg : styles.pos}`}>{compact(c.profit)}</td>
                      <td className={styles.r}>{vnd(c.avgProfit)}</td>
                      <td className={styles.r}>{pct(c.lossShare)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
          </div>
        </>
      )}
      <div className={styles.links}>
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className={styles.linkCard}><b>{l.title}</b><span>{l.desc}</span></Link>
        ))}
      </div>
    </div>
  );
}
