"use client";

import { useMemo, useState } from "react";
import { compact, count, pct } from "@/components/profit/format";
import profit from "@/components/profit/profit.module.css";
import { parseNumberInput } from "@/lib/notify/alert-form";
import { projectBudget, type BudgetModel } from "@/lib/verticals/insights";
import styles from "./insights.module.css";

const HORIZONS = [7, 14, 30, 90] as const;
const MULTIPLES = [0.5, 1, 1.5, 2] as const;
const two = (x: number): string => (Math.round(x * 100) / 100).toLocaleString("vi-VN");
const mo = (x: number): string => `${compact(Math.round(x))} đồng`;
const roundNice = (x: number): number => {
  const step = x >= 1e7 ? 1e6 : x >= 1e6 ? 1e5 : 1e4;
  return Math.max(step, Math.round(x / step) * step);
};
const scopeLabel = (m: BudgetModel): string => (m.scope === "all" ? "Toàn bộ quảng cáo" : m.scope === "platform" ? `Nền tảng ${m.label}` : `Chiến dịch ${m.label}`);

const CONFIDENCE = {
  high: { text: "Khá chắc", cls: "bPos" },
  medium: { text: "Tương đối", cls: "" },
  low: { text: "Kém chắc chắn", cls: "bWarn" },
} as const;

/**
 * "Ướm" kết quả quảng cáo: người dùng nhập số tiền định chi và số ngày, công cụ trả KHOẢNG doanh thu (hoặc chuyển đổi) có thể thu về, tính từ số liệu
 * chi tiêu của chính họ (lib/verticals/insights/ad-forecast.ts). Luôn kèm mức tin cậy và các giả định, không đưa một con số "chắc chắn".
 */
export function BudgetEstimator({ metric, models }: { metric: "revenue" | "conversions"; models: BudgetModel[] }) {
  const [idx, setIdx] = useState(0);
  const model = models[Math.min(idx, models.length - 1)]!;
  const [horizon, setHorizon] = useState<number>(30);
  const [text, setText] = useState<string>(() => String(roundNice(models[0]!.spend0 * 30)));
  const budget = parseNumberInput(text);
  const est = useMemo(() => (budget && budget > 0 ? projectBudget(model, budget, horizon) : null), [model, budget, horizon]);
  const revenue = metric === "revenue";
  const unit = (x: number) => (revenue ? mo(x) : `${count(Math.round(x))} chuyển đổi`);
  const usual = model.spend0 * horizon;

  function pick(i: number) {
    setIdx(i);
    setText(String(roundNice(models[i]!.spend0 * horizon)));
  }
  function pickHorizon(h: number) {
    setHorizon(h);
    setText(String(roundNice(model.spend0 * h)));
  }

  return (
    <div className={styles.est}>
      <p className={profit.small}>{revenue ? "Nhập số tiền định chi, Cerno ước tính khoảng doanh thu có thể thu về dựa trên chính số liệu chi tiêu gần đây của bạn." : "Nhập số tiền định chi, Cerno ước tính khoảng số chuyển đổi có thể thu về dựa trên chính số liệu chi tiêu gần đây của bạn."}</p>
      <div className={styles.estForm}>
        {models.length > 1 && (
          <label>
            <span>Tính cho</span>
            <select value={idx} onChange={(e) => pick(Number(e.target.value))} data-i18n-skip>
              {models.map((m, i) => <option key={`${m.scope}-${m.label}`} value={i}>{scopeLabel(m)}</option>)}
            </select>
          </label>
        )}
        <label>
          <span>Số tiền định chi (đồng)</span>
          <input inputMode="numeric" value={text} onChange={(e) => setText(e.target.value)} aria-label="Số tiền định chi" />
        </label>
        <label>
          <span>Trong</span>
          <select value={horizon} onChange={(e) => pickHorizon(Number(e.target.value))}>
            {HORIZONS.map((h) => <option key={h} value={h}>{`${h} ngày`}</option>)}
          </select>
        </label>
      </div>

      {!est ? (
        <div className={profit.note}>Nhập một số tiền lớn hơn 0 để xem ước tính.</div>
      ) : (
        <>
          <div className={styles.estResult}>
            <div>
              <div className={styles.estLabel}>{revenue ? "Doanh thu có thể thu về" : "Chuyển đổi có thể có"}</div>
              <div className={styles.estBig}>{`Khoảng ${unit(est.expected)}`}</div>
              <div className={profit.small}>{`Trong khoảng từ ${unit(est.low)} đến ${unit(est.high)}`}</div>
            </div>
            <div>
              <div className={styles.estLabel}>{revenue ? "Mỗi đồng chi thu về" : "Chi phí mỗi chuyển đổi"}</div>
              <div className={styles.estBig}>{revenue ? `${two(est.perUnit)} đồng` : mo(budget! / Math.max(est.expected, 1e-9))}</div>
              <span className={`${profit.badge} ${CONFIDENCE[est.confidence].cls ? profit[CONFIDENCE[est.confidence].cls] : ""}`}>{CONFIDENCE[est.confidence].text}</span>
            </div>
            {revenue && (
              <div>
                <div className={styles.estLabel}>Sau khi trừ tiền quảng cáo</div>
                <div className={styles.estBig}>{`Khoảng ${mo(est.expected - budget!)}`}</div>
                <div className={profit.small}>Chưa trừ giá vốn, phí sàn và các chi phí khác.</div>
              </div>
            )}
          </div>

          {est.beyondRange && <div className={profit.note}>{`Mức chi mỗi ngày này cao hơn mọi ngày bạn từng chi (cao nhất ${mo(model.maxDaily)} mỗi ngày), nên kết quả kém chắc chắn: chi nhiều hơn thường làm hiệu quả mỗi đồng giảm đi.`}</div>}
          {est.belowRange && <div className={profit.note}>{`Mức chi mỗi ngày này thấp hơn nhiều so với mức bạn từng chi (thấp nhất ${mo(model.minDaily)} mỗi ngày), nên kết quả kém chắc chắn.`}</div>}

          <div className={profit.tableWrap}>
            <table className={profit.table}>
              <thead>
                <tr>
                  <th>{`Nếu chi so với mức thường ngày (${mo(usual)} trong ${horizon} ngày)`}</th>
                  <th className={profit.r}>Số tiền chi</th>
                  <th className={profit.r}>{revenue ? "Doanh thu dự kiến" : "Chuyển đổi dự kiến"}</th>
                  <th className={profit.r}>{revenue ? "Mỗi đồng chi thu về" : "Chi phí mỗi chuyển đổi"}</th>
                </tr>
              </thead>
              <tbody>
                {MULTIPLES.map((k) => {
                  const e = projectBudget(model, usual * k, horizon);
                  if (!e) return null;
                  return (
                    <tr key={k}>
                      <td>{k === 1 ? "Bằng mức thường ngày" : `${k.toLocaleString("vi-VN")} lần mức thường ngày`}</td>
                      <td className={profit.r}>{mo(usual * k)}</td>
                      <td className={profit.r}>{unit(e.expected)}</td>
                      <td className={profit.r}>{revenue ? `${two(e.perUnit)} đồng` : mo((usual * k) / Math.max(e.expected, 1e-9))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      <p className={styles.method}>
        {`Cách tính: dựa trên ${count(model.days)} ngày có chi tiêu gần đây (trung bình ${mo(model.spend0)} mỗi ngày). `}
        {model.fitted ? "Mức giảm hiệu quả khi tăng ngân sách được ước lượng từ chính dữ liệu của bạn. " : "Dữ liệu chưa đủ biến động để đo mức giảm hiệu quả khi tăng ngân sách, nên dùng mức thận trọng (gấp đôi ngân sách thu về khoảng 1,8 lần). "}
        {`Khoảng thấp đến cao thể hiện độ dao động hằng ngày (${pct(model.cv, 0)}) và độ bất định của mô hình. Đây là ước tính từ quá khứ, không phải cam kết: mùa vụ, khuyến mãi, mẫu quảng cáo và đối thủ đều làm kết quả khác đi.`}
      </p>
    </div>
  );
}
