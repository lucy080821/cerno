"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { compareProducts, previousRange, type SkuCompareRow, type SkuTrend } from "@/lib/profit/compare";
import type { DateRange } from "@/lib/profit/period";
import type { ProductProfit } from "@/lib/profit/order-profit";
import type { SummaryResponse } from "./useProfit";
import { count, signed, vnd } from "./format";
import { Card } from "./Shared";
import styles from "./profit.module.css";

const TREND_LABEL: Record<SkuTrend, string> = {
  better: "Tốt hơn",
  worse: "Xấu đi",
  same: "Gần như không đổi",
  new: "Mới trong kỳ này",
  gone: "Không bán trong kỳ này",
  unknown: "Chưa so được",
};
const TREND_CLASS: Record<SkuTrend, string> = { better: styles.pos, worse: styles.neg, same: styles.muted, new: styles.muted, gone: styles.muted, unknown: styles.muted };
const MAX_ROWS = 40;

/**
 * So sánh lãi từng sản phẩm giữa kỳ đang xem và khoảng liền trước cùng độ dài (chỉ gói trả phí).
 * Gói miễn phí thấy thẻ khoá với đường dẫn nâng cấp; không gọi API kỳ trước.
 */
export function SkuCompare({ products, range, plan }: { products: ProductProfit[]; range: DateRange | null; plan: "free" | "paid" | undefined }) {
  const paid = plan === "paid";
  const prev = useMemo(() => (range ? previousRange(range.from, range.to) : null), [range]);
  const [prevProducts, setPrevProducts] = useState<ProductProfit[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!paid || !prev) {
      setPrevProducts(null);
      setError("");
      return;
    }
    const ctl = new AbortController();
    setPrevProducts(null);
    setError("");
    fetch(`/api/profit/summary?from=${prev.from}&to=${prev.to}`, { cache: "no-store", signal: ctl.signal })
      .then(async (res) => {
        const json = (await res.json().catch(() => ({}))) as SummaryResponse & { error?: string };
        if (!res.ok) throw new Error(json.error ?? "Không tải được kỳ trước.");
        setPrevProducts(json.summary?.products ?? []);
      })
      .catch((e: unknown) => {
        if (!ctl.signal.aborted) setError(e instanceof Error ? e.message : "Không tải được kỳ trước.");
      });
    return () => ctl.abort();
  }, [paid, prev]);

  const rows = useMemo<SkuCompareRow[]>(() => (prevProducts ? compareProducts(products, prevProducts) : []), [products, prevProducts]);
  const shown = rows.slice(0, MAX_ROWS);

  return (
    <Card title="Lãi từng sản phẩm: kỳ này so với kỳ trước" aside={prev ? `kỳ trước: ${prev.from} → ${prev.to}` : "chọn một khoảng thời gian để so sánh"}>
      {!paid ? (
        <p className={styles.small}>
          Gói Miễn phí chưa có so sánh lãi giữa các kỳ. <Link href="/upgrade">Xem gói trả phí</Link> để thấy sản phẩm nào tốt lên, sản phẩm nào xấu đi so với tháng trước.
        </p>
      ) : !range ? (
        <p className={styles.small}>Chọn kỳ cụ thể (ví dụ Tháng này hoặc 30 ngày gần nhất) ở thanh phía trên để so với kỳ liền trước.</p>
      ) : error ? (
        <p className={styles.small}>{error}</p>
      ) : !prevProducts ? (
        <p className={styles.small}>Đang tải kỳ trước…</p>
      ) : rows.length === 0 ? (
        <p className={styles.small}>Không có sản phẩm nào trong hai kỳ.</p>
      ) : (
        <>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Sản phẩm</th><th className={styles.r}>Lãi kỳ trước</th><th className={styles.r}>Lãi kỳ này</th><th className={styles.r}>Thay đổi</th><th className={styles.r}>Mỗi đơn (trước → nay)</th><th>Nhận định</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.key}>
                    <td data-i18n-skip><b>{r.name}</b> <span className={styles.muted}>{r.channels.join(", ")}</span></td>
                    <td className={styles.r}>{r.prevProfit === null ? "—" : vnd(r.prevProfit)}</td>
                    <td className={styles.r}>{r.curProfit === null ? "—" : vnd(r.curProfit)}</td>
                    <td className={`${styles.r} ${r.delta === null ? styles.muted : r.delta < 0 ? styles.neg : styles.pos}`}><b>{r.delta === null ? "—" : signed(r.delta)}</b></td>
                    <td className={styles.r}>{`${vnd(r.prevPerOrder)} → ${vnd(r.curPerOrder)}`}</td>
                    <td className={TREND_CLASS[r.trend]}>{TREND_LABEL[r.trend]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={styles.small} style={{ marginTop: 10 }}>
            Xếp xấu nhất lên đầu. Chỉ coi là thay đổi khi lệch ít nhất 500đ và 10% so với kỳ trước ({count(rows.length)} sản phẩm, hiện {count(shown.length)}). Đây là so sánh, không khẳng định nguyên nhân: giá, quảng cáo hay mùa vụ đều có thể tác động.
          </p>
        </>
      )}
    </Card>
  );
}
