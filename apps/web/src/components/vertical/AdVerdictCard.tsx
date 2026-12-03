"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/profit/Shared";
import { compact, count } from "@/components/profit/format";
import profit from "@/components/profit/profit.module.css";
import { breakEvenRoas, DEFAULT_AD_BENCH, goodRoas, judge, type AdBench, type AdTotals, type Block, type CampaignRow, type Verdict } from "@/lib/verticals/insights";
import { useAdBench } from "./ad-bench";
import { VERDICT_LABEL, verdictLine } from "./insight-text";
import styles from "./insights.module.css";

type VerdictBlock = Extract<Block, { type: "ad_verdict" }>;

const pctText = (x: number, digits = 1): string => `${(Math.round(x * 10 ** (2 + digits)) / 10 ** digits).toLocaleString("vi-VN")}%`;
const two = (x: number): string => (Math.round(x * 100) / 100).toLocaleString("vi-VN");

const BADGE: Record<Verdict, string> = { good: profit.bPos, ok: profit.bWarn, bad: profit.bNeg, unsure: "" };

export function VerdictBadge({ verdict }: { verdict: Verdict }) {
  return <span className={`${profit.badge} ${BADGE[verdict]}`}>{VERDICT_LABEL[verdict]}</span>;
}

/** Kết luận của một dòng số liệu gộp (cả tài khoản hoặc một nền tảng) theo mức chuẩn đang chọn. */
export function judgeTotals(t: AdTotals, minSpend: number, bench: AdBench) {
  return judge({ spend: t.spend, revenue: t.revenue, conversions: t.conversions, cvr: t.cvr, minSpend }, bench);
}

/** Một ô nhập phần trăm: gõ thoải mái, chỉ áp dụng khi rời ô hoặc nhấn Enter (giá trị ngoài khoảng cho phép được kéo về khoảng hợp lệ). */
function PercentField({ label, value, onCommit }: { label: string; value: number; onCommit: (v: number) => void }) {
  const show = (v: number) => String(Math.round(v * 1000) / 10).replace(".", ",");
  const [text, setText] = useState(show(value));
  useEffect(() => setText(show(value)), [value]);
  const commit = () => {
    const v = Number(text.replace(",", "."));
    if (Number.isFinite(v) && v > 0) onCommit(v / 100);
    else setText(show(value));
  };
  return (
    <label>
      {label}
      <span className={styles.pctWrap}>
        <input className={profit.input} inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} />
        <span>%</span>
      </span>
    </label>
  );
}

/**
 * Đánh giá "hiệu quả hay không hiệu quả" của quảng cáo: kết luận chung, so ROAS / tỷ lệ nhấp / tỷ lệ chuyển đổi với mức chuẩn,
 * kết luận từng nền tảng, và ô chỉnh mức chuẩn cho đúng với shop (mức mặc định chỉ là con số phổ biến).
 */
export function AdVerdictCard({ block, campaigns }: { block: VerdictBlock; campaigns: CampaignRow[] }) {
  const bench = useAdBench((st) => st.bench);
  const load = useAdBench((st) => st.load);
  const setBench = useAdBench((st) => st.set);
  const reset = useAdBench((st) => st.reset);
  useEffect(() => load(), [load]);

  const { total, platforms, minSpend } = block;
  const overall = judgeTotals(total, 0, bench);
  const roas = total.revenue !== null && total.spend > 0 ? total.revenue / total.spend : null;
  const roasVerdict = roas === null ? null : judge({ spend: total.spend, revenue: total.revenue, conversions: total.conversions, cvr: total.cvr, minSpend: 0 }, bench).verdict;
  const rows = campaigns.map((c) => ({ c, v: judge({ spend: c.spend, revenue: c.revenue, conversions: c.conversions, cvr: c.cvr, minSpend }, bench) }));
  const tally: Record<Verdict, { n: number; spend: number }> = { good: { n: 0, spend: 0 }, ok: { n: 0, spend: 0 }, bad: { n: 0, spend: 0 }, unsure: { n: 0, spend: 0 } };
  for (const { c, v } of rows) {
    tally[v.verdict].n += 1;
    tally[v.verdict].spend += c.spend;
  }
  const judged = tally.good.n + tally.ok.n + tally.bad.n;
  const changed = bench.ctr !== DEFAULT_AD_BENCH.ctr || bench.cvr !== DEFAULT_AD_BENCH.cvr || bench.margin !== DEFAULT_AD_BENCH.margin;

  return (
    <Card title="Đánh giá hiệu quả quảng cáo" aside={<VerdictBadge verdict={overall.verdict} />}>
      <div className={styles.vWrap}>
        <div>
          <div className={styles.vBig}>{VERDICT_LABEL[overall.verdict]}</div>
          <p className={styles.vLine}>{verdictLine(total, overall.reason, bench)}</p>
          {judged > 0 && (
            <p className={styles.vLine}>
              {`${count(tally.good.n)} chiến dịch hiệu quả, ${count(tally.ok.n)} tạm ổn, ${count(tally.bad.n)} không hiệu quả.`}
              {tally.bad.n > 0 && total.spend > 0 && " "}
              {tally.bad.n > 0 && total.spend > 0 && `${Math.round((tally.bad.spend / total.spend) * 100)}% tổng chi đang nằm ở chiến dịch không hiệu quả.`}
            </p>
          )}
        </div>

        <div className={profit.tableWrap}>
          <table className={profit.table}>
            <thead>
              <tr>
                <th>Chỉ số</th>
                <th className={profit.r}>Của bạn</th>
                <th className={profit.r}>Mức chuẩn</th>
                <th className={profit.r}>Kết quả</th>
              </tr>
            </thead>
            <tbody>
              {roas !== null && roasVerdict && (
                <tr>
                  <td>Thu về trên mỗi đồng chi</td>
                  <td className={profit.r}>{`${two(roas)}×`}</td>
                  <td className={profit.r}>{`Hòa vốn ${two(breakEvenRoas(bench))}× · hiệu quả từ ${two(goodRoas(bench))}×`}</td>
                  <td className={profit.r}><VerdictBadge verdict={roasVerdict} /></td>
                </tr>
              )}
              {total.ctr !== null && (
                <tr>
                  <td>Tỷ lệ nhấp</td>
                  <td className={profit.r}>{pctText(total.ctr, 2)}</td>
                  <td className={profit.r}>{pctText(bench.ctr, 1)}</td>
                  <td className={profit.r}><span className={`${profit.badge} ${total.ctr >= bench.ctr ? profit.bPos : profit.bWarn}`}>{total.ctr >= bench.ctr ? "Đạt chuẩn" : "Thấp hơn chuẩn"}</span></td>
                </tr>
              )}
              {total.cvr !== null && (
                <tr>
                  <td>Tỷ lệ chuyển đổi</td>
                  <td className={profit.r}>{pctText(total.cvr, 2)}</td>
                  <td className={profit.r}>{pctText(bench.cvr, 1)}</td>
                  <td className={profit.r}><span className={`${profit.badge} ${total.cvr >= bench.cvr ? profit.bPos : profit.bWarn}`}>{total.cvr >= bench.cvr ? "Đạt chuẩn" : "Thấp hơn chuẩn"}</span></td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {platforms.length > 1 && (
          <div>
            <div className={styles.vSub}>Theo nền tảng</div>
            <ul className={styles.vPlat}>
              {platforms.map((p) => {
                const j = judgeTotals(p, minSpend, bench);
                return (
                  <li key={p.name}>
                    <b data-i18n-skip>{p.name}</b>
                    <VerdictBadge verdict={j.verdict} />
                    <span className={profit.muted}>{p.revenue !== null && p.spend > 0 ? `${two(p.revenue / p.spend)}× · ` : ""}{`chi ${compact(p.spend)} đồng`}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <div className={styles.vSet}>
          <div className={styles.vSub}>Mức chuẩn dùng để đánh giá</div>
          <div className={styles.vFields}>
            <PercentField label="Biên lãi gộp trước quảng cáo" value={bench.margin} onCommit={(v) => setBench({ margin: v })} />
            <PercentField label="Tỷ lệ nhấp chuẩn" value={bench.ctr} onCommit={(v) => setBench({ ctr: v })} />
            <PercentField label="Tỷ lệ chuyển đổi chuẩn" value={bench.cvr} onCommit={(v) => setBench({ cvr: v })} />
            {changed && <button type="button" className={`${profit.btn}`} onClick={reset}>Về mức mặc định</button>}
          </div>
          <p className={styles.method}>
            Mức mặc định (biên lãi 30%, tỷ lệ nhấp 1%, tỷ lệ chuyển đổi 2%) chỉ là con số phổ biến cho bán hàng online, chưa chắc đúng với ngành hàng của bạn. Biên lãi quyết định mức hòa vốn của thu về trên mỗi đồng chi, hãy nhập biên lãi thật của shop để đánh giá sát hơn. Tỷ lệ chuyển đổi tính bằng chuyển đổi chia lượt nhấp.
          </p>
        </div>
      </div>
    </Card>
  );
}
