"use client";

import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/profit/Shared";
import { compact, count } from "@/components/profit/format";
import profit from "@/components/profit/profit.module.css";
import { breakEvenRoas, planScale, TEST_DAYS, type Block, type ScaleStatus } from "@/lib/verticals/insights";
import { parseNumberInput } from "@/lib/notify/alert-form";
import { useAdBench } from "./ad-bench";
import styles from "./insights.module.css";

type ScaleBlock = Extract<Block, { type: "ad_scale" }>;

const money = (x: number) => `${compact(Math.round(x))} đồng`;
const two = (x: number) => (Math.round(x * 100) / 100).toLocaleString("vi-VN");
const pct = (x: number, d = 1) => `${(Math.round(x * 10 ** (2 + d)) / 10 ** d).toLocaleString("vi-VN")}%`;

const STATUS: Record<ScaleStatus, { label: string; cls: string }> = {
  winner: { label: "Thắng: nên dồn tiền", cls: profit.bPos },
  testing: { label: "Đang thử", cls: "" },
  breakeven: { label: "Sát hòa vốn", cls: profit.bWarn },
  loser: { label: "Thua: nên dừng", cls: profit.bNeg },
};

/**
 * "Dồn tiền vào một sản phẩm hay rải đều?": phân loại từng chiến dịch (thắng / thua / đang thử / sát hòa vốn) theo số đơn đã có và biên lãi
 * người dùng đặt ở khung Đánh giá hiệu quả, rồi gợi ý chia ngân sách mỗi ngày và số sản phẩm nên thử cùng lúc.
 */
export function AdScaleCard({ block }: { block: ScaleBlock }) {
  const bench = useAdBench((st) => st.bench);
  const load = useAdBench((st) => st.load);
  useEffect(() => load(), [load]);

  const base = useMemo(() => planScale(block.rows, bench, { days: block.days }), [block, bench]);
  const defaultBudget = Math.max(1000, Math.round(base.advice.dailyBudget / 1000) * 1000);
  const [budgetText, setBudgetText] = useState(defaultBudget.toLocaleString("vi-VN"));
  const [budget, setBudget] = useState<number | null>(null);
  const plan = useMemo(() => planScale(block.rows, bench, { days: block.days, dailyBudget: budget ?? defaultBudget }), [block, bench, budget, defaultBudget]);
  const { advice: a, items, mode } = plan;

  const commit = () => {
    const v = parseNumberInput(budgetText);
    if (v !== null && v > 0) setBudget(v);
    else setBudgetText((budget ?? defaultBudget).toLocaleString("vi-VN"));
  };

  const winners = items.filter((i) => i.status === "winner").length;
  const losers = items.filter((i) => i.status === "loser").length;
  const daily = new Map(a.allocation.map((x) => [`${x.platform}\u0000${x.name}`, x.daily]));
  const testsRunning = a.allocation.filter((x) => x.status === "testing" && x.daily > 0);
  const perTest = testsRunning.length ? testsRunning[0]!.daily : 0;
  const stopAt = a.breakEvenCpa !== null ? a.breakEvenCpa * Math.log(10) : a.testCost !== null ? (a.testCost * Math.log(10)) / 3 : null;

  const head =
    a.headline === "focus"
      ? {
          cls: styles.scaleGood,
          title: `Nên DỒN tiền vào ${count(winners)} sản phẩm đang thắng`,
          body: (
            <>
              {`Dành khoảng ${pct(a.winnerShare, 0)} ngân sách cho sản phẩm thắng.`}
              {a.testShare > 0 && testsRunning.length > 0 && " "}
              {a.testShare > 0 && testsRunning.length > 0 && `Phần còn lại (${pct(a.testShare, 0)}) để thử tối đa ${count(testsRunning.length)} sản phẩm khác.`}
              {losers > 0 && " "}
              {losers > 0 && `Dừng ${count(losers)} sản phẩm đang thua.`}
            </>
          ),
        }
      : a.headline === "too_thin"
        ? { cls: styles.scaleBad, title: "Đang rải tiền quá mỏng", body: `Mỗi sản phẩm cần khoảng ${a.testCost !== null ? money(a.testCost) : "—"} để biết thắng hay thua, nhưng ${count(a.underfunded)} chiến dịch đang chi chưa tới một nửa số đó trong ${TEST_DAYS} ngày, nên chưa cái nào đủ đơn để kết luận. Với ngân sách này chỉ nên thử tối đa ${count(a.maxTests)} sản phẩm cùng lúc.` }
        : a.headline === "test_focused"
          ? { cls: styles.scaleWarn, title: "Chưa có sản phẩm thắng: thử tập trung", body: `Thử tối đa ${count(a.maxTests)} sản phẩm cùng lúc, mỗi cái khoảng ${money(perTest)} mỗi ngày trong ${TEST_DAYS} ngày, rồi dồn tiền vào cái thắng.` }
          : { cls: "", title: "Chưa đủ dữ liệu để biết sản phẩm nào thắng", body: "Báo cáo cần cột Lượt chuyển đổi, cùng cột Doanh thu từ quảng cáo hoặc Lượt nhấp." };

  return (
    <Card title="Dồn hay rải ngân sách?" aside={`${count(block.days)} ngày gần nhất`}>
      <div className={styles.vWrap}>
        <div className={`${styles.scaleHead} ${head.cls}`}>
          <b>{head.title}</b>
          <p>{head.body}</p>
        </div>

        {mode && (
          <>
            <div className={styles.scaleRules}>
              {stopAt !== null && (
                <div>
                  <b>Khi nào dừng</b>
                  <span>{`Chi quá ${money(stopAt)} cho một sản phẩm mà chưa có đơn nào thì dừng.`}</span>
                </div>
              )}
              {a.testCost !== null && (
                <div>
                  <b>Thử một sản phẩm tốn</b>
                  <span>{`Khoảng ${money(a.testCost)}, chi trong ${TEST_DAYS} ngày.`}</span>
                </div>
              )}
              <div>
                <b>Khi đã thắng</b>
                <span>Tăng ngân sách từ từ, khoảng 20–30% mỗi 3–4 ngày, tránh tăng gấp đôi một lần.</span>
              </div>
            </div>

            <label className={styles.scaleBudget}>
              Ngân sách mỗi ngày
              <span className={styles.pctWrap}>
                <input className={profit.input} inputMode="numeric" value={budgetText} onChange={(e) => setBudgetText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} />
                <span>đồng</span>
              </span>
            </label>

            <div className={profit.tableWrap}>
              <table className={profit.table}>
                <thead>
                  <tr>
                    <th>Chiến dịch / sản phẩm</th>
                    <th className={profit.r}>Đã chi</th>
                    <th className={profit.r}>Đơn</th>
                    <th className={profit.r}>{mode === "roas" ? "Thu về / đồng chi" : "Tỷ lệ chuyển đổi"}</th>
                    <th>Kết luận</th>
                    <th className={profit.r}>Gợi ý mỗi ngày</th>
                    <th>Ghi chú</th>
                  </tr>
                </thead>
                <tbody>
                  {items.slice(0, 20).map((i) => {
                    const d = daily.get(`${i.platform}\u0000${i.name}`) ?? 0;
                    const note =
                      i.status === "testing"
                        ? i.needMore !== null && i.needMore > 0
                          ? `Cần chi thêm khoảng ${money(i.needMore)} để biết`
                          : "Cần thêm dữ liệu"
                        : i.status === "loser"
                          ? "Tạm dừng, chuyển tiền sang sản phẩm thắng"
                          : i.status === "breakeven"
                            ? "Không lỗ không lãi: chỉ giữ nếu cần doanh số"
                            : "Tăng ngân sách từ từ";
                    return (
                      <tr key={`${i.platform}\u0000${i.name}`}>
                        <td>
                          <span data-i18n-skip>{i.name}</span>
                          {i.platform && <span className={profit.muted} data-i18n-skip>{` · ${i.platform}`}</span>}
                        </td>
                        <td className={profit.r}>{compact(i.spend)}</td>
                        <td className={profit.r}>{i.conversions === null ? "—" : count(i.conversions)}</td>
                        <td className={profit.r}>{i.value === null ? "—" : mode === "roas" ? `${two(i.value)}×` : pct(i.value, 2)}</td>
                        <td><span className={`${profit.badge} ${STATUS[i.status].cls}`}>{STATUS[i.status].label}</span></td>
                        <td className={profit.r}>{d > 0 ? compact(d) : "0"}</td>
                        <td className={profit.muted}>{note}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        <p className={styles.method}>
          {"Mỗi chiến dịch được coi là một sản phẩm hoặc mẫu quảng cáo đang thử; đặt tên chiến dịch theo sản phẩm thì kết quả chính là sản phẩm nên dồn tiền. Kết luận dựa trên số đơn đã có (khoảng tin cậy 90%) chứ không chỉ con số hiện tại, vì vài đơn đầu dao động rất mạnh."}{" "}
          {mode === "roas" ? `Mức hòa vốn ${two(breakEvenRoas(bench))}× lấy từ biên lãi ${pct(bench.margin, 0)} ở khung Đánh giá hiệu quả.` : `Mức chuẩn tỷ lệ chuyển đổi ${pct(bench.cvr, 1)} lấy từ khung Đánh giá hiệu quả.`}{" "}
          {"Đây là gợi ý để thử, không phải cam kết."}
        </p>
      </div>
    </Card>
  );
}
