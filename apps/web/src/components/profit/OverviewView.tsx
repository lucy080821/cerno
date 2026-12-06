"use client";

import Link from "next/link";
import { HBars, LineArea, PeriodBars } from "./charts";
import { REASON_LABEL } from "./reasons";
import { compact, count, pct, signed, vnd } from "./format";
import { Card, ErrorBox, FeeEstimateNote, Kpi, Loading, MissingCostNote, ShipEstimateNote, autoCategoryCount } from "./Shared";
import { todoText } from "./TodosView";
import { useProfitSummary } from "./useProfit";
import { EmptyPeriod, PeriodBar } from "./PeriodBar";
import { isFiltering } from "@/lib/profit/period";
import { usePeriod } from "@/lib/profit/period-store";
import { cumulativeProfit, moneyShares, profitByPeriod, topProducts, verdictOf, type ProfitGrain, type Verdict } from "@/lib/profit/overview";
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

/** Thanh chia "cứ 100đ doanh thu": giá vốn, phí sàn, quảng cáo, lãi. */
function MoneyBar({ s }: { s: ProfitSummary }) {
  const m = moneyShares(s);
  if (!m) return <p className={styles.small}>{"Chưa có doanh thu để chia."}</p>;
  const parts = [
    { key: "cost", label: "Giá vốn", value: m.cost, cls: styles.segCost },
    { key: "fee", label: "Phí sàn", value: m.fee, cls: styles.segFee },
    { key: "ads", label: "Quảng cáo", value: m.ads, cls: styles.segAds },
    { key: "profit", label: "Lãi", value: m.profit, cls: styles.segProfit },
  ];
  const clamp = (v: number) => Math.max(0, v);
  return (
    <>
      <div className={styles.stackBar} aria-label="Cứ 100 đồng doanh thu">
        {parts.map((p) => (
          <div key={p.key} className={`${styles.seg} ${p.cls}`} style={{ width: `${clamp(p.value) * 100}%` }} title={`${p.label} ${pct(p.value)}`} />
        ))}
      </div>
      <div className={styles.legend}>
        {parts.map((p) => (
          <span key={p.key}>
            <i className={`${styles.dot} ${p.cls}`} /> {p.label} <b>{`${Math.round(clamp(p.value) * 100)}%`}</b>
          </span>
        ))}
      </div>
      <p className={styles.small} style={{ marginTop: 10 }}>
        {`Trên mỗi 100 đồng doanh thu thực: giá vốn ${Math.round(clamp(m.cost) * 100)}%, phí sàn ${Math.round(clamp(m.fee) * 100)}%, quảng cáo ${Math.round(clamp(m.ads) * 100)}%, còn lại lãi ${Math.round(clamp(m.profit) * 100)}%.`}
      </p>
    </>
  );
}

const GRAIN_TITLE: Record<ProfitGrain, string> = { day: "Lãi theo ngày", week: "Lãi theo tuần", month: "Lãi theo tháng", quarter: "Lãi theo quý" };
const GRAIN_BEST: Record<ProfitGrain, string> = { day: "Ngày lãi nhất", week: "Tuần lãi nhất", month: "Tháng lãi nhất", quarter: "Quý lãi nhất" };

/** Lãi gộp theo tuần/tháng/quý (tự chọn theo độ dài kỳ) thay cho cột theo từng ngày quá dày. */
function ProfitByPeriod({ daily }: { daily: ProfitSummary["daily"] }) {
  const { grain, rows } = profitByPeriod(daily);
  const best = rows.reduce<(typeof rows)[number] | null>((b, r) => (r.orders > 0 && (!b || r.profit > b.profit) ? r : b), null);
  const lossCount = rows.filter((r) => r.profit < 0).length;
  return (
    <Card title={GRAIN_TITLE[grain]} aside={<Link href="/profit">Xem lãi lỗ</Link>}>
      {rows.length === 0 ? (
        <p className={styles.small}>Chưa có ngày đặt hàng để vẽ.</p>
      ) : (
        <>
          <PeriodBars data={rows.map((r) => ({ key: r.key, label: r.label, value: r.profit }))} />
          <p className={styles.small} style={{ marginTop: 8 }}>
            {best && <>{GRAIN_BEST[grain]}: <b>{best.label}</b>{` (${compact(best.profit)}). `}</>}
            {lossCount > 0 ? `${count(lossCount)} kỳ bị lỗ.` : "Không có kỳ nào bị lỗ."}
          </p>
        </>
      )}
    </Card>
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

/** Trang Tổng quan: kết luận tình hình, các con số chính, lãi theo ngày, cứ 100đ đi đâu, việc nên làm và sản phẩm nổi bật. */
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
            <ProfitByPeriod daily={s.daily} />
            <Card title="Cứ 100 đồng doanh thu đi đâu" aside={<Link href="/costs">Xem chi phí</Link>}>
              <MoneyBar s={s} />
            </Card>
          </div>

          <div className={styles.grid2}>
            <Card title="Lãi tích luỹ" aside="cộng dồn cả kỳ"><LineArea data={cumulativeProfit(s.daily)} /></Card>
            <Card title="Vì sao đơn lỗ" aside={s.loss > 0 ? `${count(s.loss)} đơn lỗ` : undefined}>
              {s.reasons.length === 0 ? (
                <p className={styles.small}>Không có đơn lỗ nào trong kỳ.</p>
              ) : (
                <HBars rows={s.reasons.map((r) => ({ label: REASON_LABEL[r.reason], value: r.amount, text: `${count(r.orders)} đơn · ${compact(-r.amount)}`, tone: "neg" as const }))} userLabels={false} />
              )}
            </Card>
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

          <div className={styles.grid2}>
          <Card title="Lãi theo kênh" aside={<Link href="/profit">Chi tiết theo kênh</Link>}>
            {s.channels.length === 0 ? (
              <p className={styles.small}>Chưa có kênh nào.</p>
            ) : (
              <HBars rows={s.channels.map((c) => ({ label: c.channel, value: c.profit, text: `${compact(c.profit)} · ${count(c.orders)} đơn`, tone: c.profit < 0 ? ("neg" as const) : ("pos" as const) }))} />
            )}
          </Card>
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
