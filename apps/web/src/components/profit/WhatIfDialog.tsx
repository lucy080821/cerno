"use client";

import { useEffect, useMemo, useState } from "react";
import { parseNumber } from "@/lib/google/parse-number";
import type { ActionInput, ActionPlan, ActionKind, MeasureDays } from "@/lib/profit/actions";
import { MEASURE_DAYS, DEFAULT_MEASURE_DAYS } from "@/lib/profit/actions";
import { simulateScenario, useActions, type ScenarioBody, type ScenarioResponse } from "@/lib/profit/actions-api";
import type { ProductProfit } from "@/lib/profit/order-profit";
import { pct, signed, vnd } from "./format";
import styles from "./profit.module.css";

const NO_PRODUCT = "";
const toInput = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(Math.round(n)));

export interface WhatIfPreset {
  /** Khoá sản phẩm chọn sẵn (`ProductProfit.key`). */
  key?: string | null;
  /** Mức đổi giá (%) điền sẵn. */
  deltaPct?: number;
}

/** Hiệu hai số tiền/tỷ lệ để tô màu: dương xanh, âm đỏ. */
function Delta({ before, after, kind = "money" }: { before: number | null; after: number | null; kind?: "money" | "pct" }) {
  if (before === null || after === null) return <span className={styles.muted}>—</span>;
  const d = after - before;
  const text = kind === "pct" ? `${d > 0 ? "+" : d < 0 ? "-" : ""}${(Math.abs(d) * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} điểm %` : signed(d);
  return <b className={d > 0 ? styles.pos : d < 0 ? styles.neg : styles.muted}>{Math.round(d * 1000) === 0 ? "không đổi" : text}</b>;
}

/**
 * "Thử thay đổi": kéo giá bán, nhập giá vốn mới hoặc đổi quảng cáo rồi xem lãi trước/sau (mô phỏng chỉ đọc, `POST /api/profit/simulate`).
 * Giả định số đơn không đổi. Nếu bạn đã đổi thật trên sàn, bấm "Theo dõi thay đổi này" để Cerno đo lại sau vài ngày.
 */
export function WhatIfDialog({ products, preset, canTrack, onTrack, onClose }: {
  products: ProductProfit[];
  preset?: WhatIfPreset;
  /** Có quyền ghi (owner/editor) và đã chạy migration 0027. */
  canTrack: boolean;
  onTrack: (input: ActionInput) => Promise<void>;
  onClose: () => void;
}) {
  const choices = useMemo(() => products.filter((p) => p.profit !== null && p.orders > 0).sort((a, b) => b.revenue - a.revenue).slice(0, 300), [products]);
  const [key, setKey] = useState<string>(preset?.key && choices.some((p) => p.key === preset.key) ? preset.key : preset?.key === undefined ? (choices[0]?.key ?? NO_PRODUCT) : NO_PRODUCT);
  const [priceText, setPriceText] = useState(preset?.deltaPct ? String(preset.deltaPct) : "");
  const [costText, setCostText] = useState("");
  const [adsText, setAdsText] = useState("");
  const [result, setResult] = useState<ScenarioResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tracking, setTracking] = useState(false);
  const [days, setDays] = useState<MeasureDays>(DEFAULT_MEASURE_DAYS);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const product = choices.find((p) => p.key === key) ?? null;
  const num = (t: string): number | null => (t.trim() === "" ? null : parseNumber(t));
  const price = num(priceText);
  const cost = num(costText);
  const ads = num(adsText);
  const priceOk = price === null || (price >= -90 && price <= 1000);
  const costOk = cost === null || (cost >= 0 && cost <= 1_000_000_000);
  const adsOk = ads === null || (ads >= -100 && ads <= 1000);
  const hasPriceOrCost = (price !== null && price !== 0) || cost !== null;
  const hasAds = ads !== null && ads !== 0;
  const valid = priceOk && costOk && adsOk && (hasAds || (hasPriceOrCost && !!product)) && (!hasPriceOrCost || !!product);

  const plan: ActionPlan = {
    ...(price !== null && price !== 0 && priceOk ? { deltaPct: price } : {}),
    ...(cost !== null && costOk ? { unitCost: cost } : {}),
    ...(hasAds && adsOk ? { adsDeltaPct: ads as number } : {}),
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Tính lại sau 350ms ngừng gõ; yêu cầu cũ bị huỷ để kết quả muộn không đè kết quả mới.
  useEffect(() => {
    setSaved(false);
    if (!valid) {
      setResult(null);
      setError("");
      return;
    }
    const body: ScenarioBody = {
      prices: product && plan.deltaPct !== undefined ? [{ key: product.key, deltaPct: plan.deltaPct }] : [],
      unitCosts: product && plan.unitCost !== undefined ? [{ key: product.key, unitCost: plan.unitCost }] : [],
      ads: plan.adsDeltaPct !== undefined ? [{ channel: "*", deltaPct: plan.adsDeltaPct }] : [],
    };
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      setBusy(true);
      setError("");
      try {
        setResult(await simulateScenario(body, ctl.signal));
      } catch (e) {
        if (!ctl.signal.aborted) setError(e instanceof Error ? e.message : "Không mô phỏng được, thử lại sau.");
      } finally {
        if (!ctl.signal.aborted) setBusy(false);
      }
    }, 350);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, priceText, costText, adsText]);

  const productResult = result?.products.find((p) => p.key === key) ?? null;
  const kind: ActionKind = plan.deltaPct !== undefined ? "whatif_price" : plan.unitCost !== undefined ? "whatif_cost" : "whatif_ads";

  async function track() {
    setSaving(true);
    setError("");
    try {
      await onTrack({
        source: "whatif", kind, plan, days, note: note.trim() || undefined,
        ...(product && kind !== "whatif_ads" ? { subjectKey: product.key, subjectName: product.name } : {}),
      });
      setSaved(true);
      setTracking(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được, thử lại sau.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={styles.overlay} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-label="Thử thay đổi" style={{ width: "min(640px, 100%)", overflowY: "auto" }}>
        <div className={styles.dialogHead}>
          <div>
            <h2>Thử thay đổi</h2>
            <div className={styles.small}>Mô phỏng: không thay đổi dữ liệu hay giá trên sàn của bạn.</div>
          </div>
          <button className={styles.btn} onClick={onClose}>Đóng</button>
        </div>

        <label className={styles.small} htmlFor="whatif-product">Sản phẩm</label>
        <select id="whatif-product" className={styles.input} value={key} onChange={(e) => setKey(e.target.value)}>
          <option value={NO_PRODUCT}>Không chọn sản phẩm (chỉ đổi quảng cáo)</option>
          {choices.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
        </select>
        {product && <div className={styles.small}>{`Giá bán trung bình ${vnd(product.avgPrice)} · giá vốn ${vnd(product.unitCost)} mỗi cái · lãi ${vnd(product.profitPerOrder)} mỗi đơn`}</div>}

        <label className={styles.small} htmlFor="whatif-price">{`Đổi giá bán (%), từ -90 đến 1000${product ? ` · ${vnd((product.avgPrice ?? 0) * (1 + (price ?? 0) / 100))} mỗi cái` : ""}`}</label>
        <div className={styles.toolbar}>
          <input type="range" min={-50} max={100} step={1} value={Math.max(-50, Math.min(100, price ?? 0))} disabled={!product} aria-label="Đổi giá bán" style={{ flex: 1, minWidth: 140 }} onChange={(e) => setPriceText(e.target.value === "0" ? "" : e.target.value)} />
          <input id="whatif-price" className={`${styles.input} ${styles.costInput}`} value={priceText} inputMode="decimal" placeholder="0" disabled={!product} aria-invalid={!priceOk} onChange={(e) => setPriceText(e.target.value)} />
        </div>

        <label className={styles.small} htmlFor="whatif-cost">Giá vốn mỗi cái mới (đồng, để trống = giữ nguyên)</label>
        <input id="whatif-cost" className={`${styles.input} ${styles.costInput}`} style={{ width: 180, textAlign: "right" }} value={costText} inputMode="decimal" placeholder={toInput(product?.unitCost)} disabled={!product} aria-invalid={!costOk} onChange={(e) => setCostText(e.target.value)} />

        <label className={styles.small} htmlFor="whatif-ads">Đổi chi phí quảng cáo của mọi kênh (%), từ -100 đến 1000</label>
        <div className={styles.toolbar}>
          <input type="range" min={-100} max={100} step={5} value={Math.max(-100, Math.min(100, ads ?? 0))} aria-label="Đổi chi phí quảng cáo" style={{ flex: 1, minWidth: 140 }} onChange={(e) => setAdsText(e.target.value === "0" ? "" : e.target.value)} />
          <input id="whatif-ads" className={`${styles.input} ${styles.costInput}`} value={adsText} inputMode="decimal" placeholder="0" aria-invalid={!adsOk} onChange={(e) => setAdsText(e.target.value)} />
        </div>

        {!valid && <div className={styles.note}>Hãy đổi ít nhất một thứ (giá bán, giá vốn hoặc quảng cáo) để xem lãi thay đổi thế nào.</div>}
        {error && <div className={styles.note} role="alert">{error}</div>}

        {valid && result && (
          <div className={styles.stack} style={{ opacity: busy ? 0.6 : 1 }}>
            {productResult && (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead><tr><th>Sản phẩm này</th><th className={styles.r}>Trước</th><th className={styles.r}>Sau</th><th className={styles.r}>Chênh</th></tr></thead>
                  <tbody>
                    <tr><td>Giá bán trung bình</td><td className={styles.r}>{vnd(productResult.before.avgPrice)}</td><td className={styles.r}>{vnd(productResult.after.avgPrice)}</td><td className={styles.r}><Delta before={productResult.before.avgPrice} after={productResult.after.avgPrice} /></td></tr>
                    <tr><td>Lãi mỗi đơn</td><td className={styles.r}>{vnd(productResult.before.profitPerOrder)}</td><td className={styles.r}>{vnd(productResult.after.profitPerOrder)}</td><td className={styles.r}><Delta before={productResult.before.profitPerOrder} after={productResult.after.profitPerOrder} /></td></tr>
                    <tr><td>Tổng lãi sản phẩm</td><td className={styles.r}>{vnd(productResult.before.profit)}</td><td className={styles.r}>{vnd(productResult.after.profit)}</td><td className={styles.r}><Delta before={productResult.before.profit} after={productResult.after.profit} /></td></tr>
                  </tbody>
                </table>
              </div>
            )}
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead><tr><th>Cả cửa hàng</th><th className={styles.r}>Trước</th><th className={styles.r}>Sau</th><th className={styles.r}>Chênh</th></tr></thead>
                <tbody>
                  <tr><td>Tổng lãi</td><td className={styles.r}>{vnd(result.before.profit)}</td><td className={styles.r}>{vnd(result.after.profit)}</td><td className={styles.r}><Delta before={result.before.profit} after={result.after.profit} /></td></tr>
                  <tr><td>Biên lãi</td><td className={styles.r}>{pct(result.before.margin)}</td><td className={styles.r}>{pct(result.after.margin)}</td><td className={styles.r}><Delta before={result.before.margin} after={result.after.margin} kind="pct" /></td></tr>
                  <tr><td>Số đơn lỗ</td><td className={styles.r}>{result.before.lossOrders.toLocaleString("vi-VN")}</td><td className={styles.r}>{result.after.lossOrders.toLocaleString("vi-VN")}</td><td className={styles.r}>{signedCount(result.after.lossOrders - result.before.lossOrders)}</td></tr>
                </tbody>
              </table>
            </div>
            <p className={styles.small}>Giả định số đơn không đổi khi bạn đổi giá (thực tế tăng giá thường làm đơn giảm). Phí sàn được tính lại theo giá mới. Chỉ tính các đơn đã có giá vốn.</p>
          </div>
        )}

        {saved && <div className={styles.note}>{`Đã lưu. Cerno sẽ đo lại sau ${days} ngày và hiện kết quả ở tab "Đã làm" của trang Việc cần làm.`}</div>}
        {valid && result && canTrack && !saved && (
          tracking ? (
            <div className={styles.stack}>
              <div className={styles.small}>Dùng khi bạn đã đổi thật trên sàn. Cerno so sánh lãi trước và sau ngày hôm nay, không khẳng định nguyên nhân.</div>
              <div className={styles.toolbar}>
                <span className={styles.small}>Đo lại sau</span>
                {MEASURE_DAYS.map((d) => <button key={d} type="button" className={`${styles.chip} ${days === d ? styles.chipOn : ""}`} onClick={() => setDays(d)}>{`${d} ngày`}</button>)}
              </div>
              <input className={styles.input} value={note} maxLength={300} placeholder="Ghi chú ngắn về việc bạn đã làm (không bắt buộc)" aria-label="Ghi chú" onChange={(e) => setNote(e.target.value)} />
              <div className={styles.toolbar}>
                <button className={`${styles.btn} ${styles.primary}`} disabled={saving} onClick={() => void track()}>{saving ? "Đang lưu…" : "Lưu và theo dõi"}</button>
                <button className={styles.btn} disabled={saving} onClick={() => setTracking(false)}>Hủy</button>
              </div>
            </div>
          ) : (
            <div className={styles.toolbar}>
              <button className={`${styles.btn} ${styles.primary}`} onClick={() => setTracking(true)}>Theo dõi thay đổi này</button>
              <span className={styles.small}>Bạn đã đổi thật trên sàn? Cerno sẽ đo kết quả thật sau vài ngày.</span>
            </div>
          )
        )}
      </div>
    </div>
  );
}

const signedCount = (n: number) => <b className={n < 0 ? styles.pos : n > 0 ? styles.neg : styles.muted}>{n === 0 ? "không đổi" : `${n > 0 ? "+" : ""}${n.toLocaleString("vi-VN")}`}</b>;

/** Hộp thoại "Thử thay đổi" đã nối sẵn với việc theo dõi (chỉ gọi API việc đã làm khi hộp thoại được mở). */
export function WhatIfHost({ products, preset, onClose }: { products: ProductProfit[]; preset?: WhatIfPreset; onClose: () => void }) {
  const { data, add } = useActions();
  return <WhatIfDialog products={products} preset={preset} canTrack={!!data?.available && !!data?.editable} onTrack={async (input) => { await add(input); }} onClose={onClose} />;
}
