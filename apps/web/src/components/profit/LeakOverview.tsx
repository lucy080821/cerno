"use client";

import Link from "next/link";
import { useMemo } from "react";
import { buildLeaks } from "@/lib/profit/leaks";
import type { ProfitSummary } from "@/lib/profit/order-profit";
import { HBars } from "./charts";
import { compact, count, signed, vnd } from "./format";
import { REASON_LABEL } from "./reasons";
import { Card } from "./Shared";
import styles from "./profit.module.css";

/**
 * "Tiền đang rò rỉ": một màn gom các khoản mất tiền theo nguyên nhân (không cộng trùng) và theo sản phẩm (cùng khoản, xem chú thích).
 */
export function LeakOverview({ summary }: { summary: ProfitSummary }) {
  const leak = useMemo(() => buildLeaks(summary), [summary]);
  const none = leak.lossTotal === 0 && leak.products.length === 0 && leak.adHeavy.length === 0;
  return (
    <Card title="Tiền đang rò rỉ" aside="các khoản mất tiền trong kỳ đang xem">
      {none ? (
        <p className={styles.small}>
          Chưa thấy khoản nào đang kéo lãi xuống.{leak.unknownOrders > 0 ? ` Còn ${count(leak.unknownOrders)} đơn thiếu giá vốn nên chưa kiểm tra được hết.` : ""}
        </p>
      ) : (
        <div className={styles.grid2}>
          <div>
            <div className={styles.small}>Tổng tiền mất ở {count(leak.lossOrders)} đơn lỗ</div>
            <div className={styles.neg} style={{ fontSize: 30, fontWeight: 800, margin: "4px 0 14px" }}>{vnd(leak.lossTotal)}</div>
            {leak.reasons.length > 0 && (
              <HBars userLabels={false} rows={leak.reasons.map((r) => ({ label: REASON_LABEL[r.reason], value: r.amount, text: `${count(r.orders)} đơn · ${compact(-r.amount)}`, tone: "neg" as const }))} />
            )}
            <p className={styles.small} style={{ marginTop: 10 }}>Mỗi đơn lỗ chỉ tính vào một nguyên nhân, nên các dòng cộng lại đúng bằng tổng.</p>
          </div>
          <div>
            {leak.products.length > 0 && (
              <>
                <h4 className={styles.subhead}>Sản phẩm đang kéo lãi xuống</h4>
                <table className={styles.table}>
                  <thead><tr><th>Sản phẩm</th><th className={styles.r}>Đơn</th><th className={styles.r}>Lãi</th><th className={styles.r}>Mỗi đơn</th></tr></thead>
                  <tbody>
                    {leak.products.map((p) => (
                      <tr key={p.key}>
                        <td data-i18n-skip><b>{p.name}</b>{p.sku ? <span className={styles.muted}> · {p.sku}</span> : null}</td>
                        <td className={styles.r}>{count(p.orders)}</td>
                        <td className={`${styles.r} ${styles.neg}`}><b>{signed(p.profit)}</b></td>
                        <td className={styles.r}>{signed(p.profitPerOrder)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
            {leak.adHeavy.length > 0 && (
              <>
                <h4 className={styles.subhead}>Quảng cáo ăn hết phần lớn lãi</h4>
                <table className={styles.table}>
                  <thead><tr><th>Sản phẩm</th><th className={styles.r}>Quảng cáo/đơn</th><th className={styles.r}>Phần còn lại/đơn</th></tr></thead>
                  <tbody>
                    {leak.adHeavy.map((p) => (
                      <tr key={p.key}>
                        <td data-i18n-skip><b>{p.name}</b></td>
                        <td className={`${styles.r} ${styles.neg}`}>{vnd(p.adPerOrder)}</td>
                        <td className={styles.r}>{vnd(p.grossPerOrder)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
            <p className={styles.small} style={{ marginTop: 10 }}>
              Phần này là cách nhìn khác của cùng khoản tiền ở bên trái, nên KHÔNG cộng lại.
              {leak.thinOrders > 0 ? ` Thêm ${count(leak.thinOrders)} đơn lãi dưới 5%.` : ""}{" "}
              <Link href="/todos">Xem việc cần làm</Link>.
            </p>
          </div>
        </div>
      )}
      {leak.unknownOrders > 0 && (
        <p className={styles.small} style={{ marginTop: 12 }}>
          {count(leak.unknownOrders)} đơn thiếu giá vốn nên chưa tính được lãi, số tiền của chúng chưa nằm trong tổng trên. <Link href="/products?filter=missing">Nhập giá vốn</Link>.
        </p>
      )}
      {(leak.feeEstimated > 0 || leak.shipEstimated > 0) && (
        <p className={styles.small} style={{ marginTop: 6 }}>{`${count(leak.feeEstimated)} đơn dùng phí sàn ước tính, nên con số phí và lãi của chúng có thể lệch.`}</p>
      )}
    </Card>
  );
}
