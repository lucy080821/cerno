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

type Tone = "good" | "bad" | "same";
const toneOf = (d: number | null): Tone => (d === null || Math.abs(d) < 1 ? "same" : d > 0 ? "good" : "bad");
const toneClass = (t: Tone) => (t === "good" ? styles.wiGood : t === "bad" ? styles.wiBad : styles.wiSame);
const PRICE_QUICK = [-10, -5, 5, 10, 20];
const ADS_QUICK = [-50, -20, 20, 50];
const pctLabel = (v: number) => `${v > 0 ? "+" : ""}${v}%`;

/** Câu kết luận bằng lời thường cho "lãi mỗi đơn" (hoặc tổng lãi) trước → sau. */
function verdictOf(before: number | null, after: number | null, per: boolean): { tone: Tone; text: string } {
  if (before === null || after === null) return { tone: "same", text: "Chưa đủ dữ liệu để so sánh." };
  const d = after - before;
  if (Math.abs(d) < 1) return { tone: "same", text: per ? "Lãi mỗi đơn gần như không đổi." : "Tổng lãi gần như không đổi." };
  if (before < 0 && after >= 0) return { tone: "good", text: per ? `Hết lỗ: mỗi đơn từ lỗ ${vnd(-before)} thành lãi ${vnd(after)}.` : `Hết lỗ: từ lỗ ${vnd(-before)} thành lãi ${vnd(after)}.` };
  if (before < 0 && after < 0) return d > 0 ? { tone: "good", text: per ? `Vẫn lỗ nhưng bớt lỗ ${vnd(d)} mỗi đơn.` : `Vẫn lỗ nhưng bớt lỗ ${vnd(d)}.` } : { tone: "bad", text: per ? `Lỗ nặng hơn ${vnd(-d)} mỗi đơn.` : `Lỗ nặng hơn ${vnd(-d)}.` };
  if (after < 0) return { tone: "bad", text: per ? `Chuyển từ lãi sang lỗ: mỗi đơn lỗ ${vnd(-after)}.` : `Chuyển từ lãi sang lỗ ${vnd(-after)}.` };
  return d > 0 ? { tone: "good", text: per ? `Lãi thêm ${vnd(d)} mỗi đơn.` : `Lãi thêm ${vnd(d)}.` } : { tone: "bad", text: per ? `Lãi giảm ${vnd(-d)} mỗi đơn.` : `Lãi giảm ${vnd(-d)}.` };
}

/** Hai ô "Hiện tại" → "Sau khi đổi", số lớn, ô sau tô xanh/đỏ theo kết quả. */
function Compare({ before, after, fmt, higherIsBetter = true }: { before: number | null; after: number | null; fmt: (n: number | null) => string; higherIsBetter?: boolean }) {
  const d = before === null || after === null ? null : (after - before) * (higherIsBetter ? 1 : -1);
  const tone = toneOf(d === null ? null : Math.abs(after! - before!) < 1e-9 ? 0 : d);
  return (
    <div className={styles.wiCompare}>
      <div className={styles.wiBox}><span className={styles.wiBoxLabel}>Hiện tại</span><b className={styles.wiBoxVal}>{fmt(before)}</b></div>
      <span className={styles.wiArrow} aria-hidden="true">→</span>
      <div className={`${styles.wiBox} ${toneClass(tone)}`}><span className={styles.wiBoxLabel}>Sau khi đổi</span><b className={styles.wiBoxVal}>{fmt(after)}</b></div>
    </div>
  );
}

/** Hai thanh ngang cùng thang đo, có vạch số 0: bên phải là lãi, bên trái là lỗ. */
function Bars({ before, after, fmt }: { before: number; after: number; fmt: (n: number) => string }) {
  const lo = Math.min(0, before, after);
  const hi = Math.max(0, before, after);
  const range = hi - lo || 1;
  const zero = (-lo / range) * 100;
  const bar = (v: number) => ({ left: `${v >= 0 ? zero : zero - (Math.abs(v) / range) * 100}%`, width: `${(Math.abs(v) / range) * 100}%` });
  const row = (label: string, v: number, cls: string) => (
    <div className={styles.wiBarRow}>
      <div className={styles.wiBarHead}><span>{label}</span><b className={v < 0 ? styles.neg : undefined}>{fmt(v)}</b></div>
      <div className={styles.wiTrack}><span className={styles.wiZero} style={{ left: `${zero}%` }} /><span className={`${styles.wiBar} ${cls}`} style={bar(v)} /></div>
    </div>
  );
  return (
    <div className={styles.wiBars}>
      {row("Hiện tại", before, styles.wiBarBefore)}
      {row("Sau khi đổi", after, after >= 0 ? styles.wiBarGood : styles.wiBarBad)}
    </div>
  );
}

function Verdict({ tone, text }: { tone: Tone; text: string }) {
  return <div className={`${styles.wiVerdict} ${toneClass(tone)}`} role="status">{text}</div>;
}

/** Một thông số nhỏ: tên + trước → sau. */
function Mini({ label, before, after, tone }: { label: string; before: string; after: string; tone: Tone }) {
  return <div className={styles.wiMini}><span className={styles.wiBoxLabel}>{label}</span><span>{before} <i aria-hidden="true">→</i> <b className={toneClass(tone)}>{after}</b></span></div>;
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

  const newPrice = product ? (product.avgPrice ?? 0) * (1 + (price ?? 0) / 100) : null;
  const storeVerdict = result ? verdictOf(result.before.profit, result.after.profit, false) : null;
  const marginD = result && result.before.margin !== null && result.after.margin !== null ? result.after.margin - result.before.margin : null;
  const lossD = result ? result.before.lossOrders - result.after.lossOrders : 0;

  return (
    <div className={styles.overlay} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-label="Thử thay đổi" style={{ width: "min(680px, 100%)", maxHeight: "min(860px, 94vh)", overflowY: "auto" }}>
        <div className={styles.dialogHead}>
          <div>
            <h2>Thử thay đổi</h2>
            <div className={styles.small}>Thử trước xem lãi thay đổi thế nào. Đây chỉ là mô phỏng, không đổi dữ liệu hay giá trên sàn của bạn.</div>
          </div>
          <button className={styles.btn} onClick={onClose}>Đóng</button>
        </div>

        <section className={styles.wiStep}>
          <h3 className={styles.wiStepHead}><span className={styles.wiNum}>1</span>Chọn sản phẩm muốn thử</h3>
          <select id="whatif-product" className={styles.input} value={key} aria-label="Sản phẩm" onChange={(e) => setKey(e.target.value)}>
            <option value={NO_PRODUCT}>Không chọn sản phẩm (chỉ đổi quảng cáo)</option>
            {choices.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
          </select>
          {product && (
            <div className={styles.wiFacts}>
              <div><span className={styles.wiBoxLabel}>Giá bán trung bình</span><b>{vnd(product.avgPrice)}</b></div>
              <div><span className={styles.wiBoxLabel}>Giá vốn mỗi cái</span><b>{vnd(product.unitCost)}</b></div>
              <div><span className={styles.wiBoxLabel}>Lãi mỗi đơn hiện tại</span><b className={(product.profitPerOrder ?? 0) < 0 ? styles.neg : styles.pos}>{signed(product.profitPerOrder)}</b></div>
            </div>
          )}
        </section>

        <section className={styles.wiStep}>
          <h3 className={styles.wiStepHead}><span className={styles.wiNum}>2</span>Bạn muốn thử đổi gì?</h3>
          <div className={styles.wiCards}>
            <div className={styles.wiCard}>
              <div className={styles.wiCardHead}><b>Giá bán</b><span className={styles.small}>Tăng hoặc giảm giá so với hiện tại</span></div>
              {product ? (
                <div className={styles.wiBig}>{vnd(product.avgPrice)} <i aria-hidden="true">→</i> <b className={toneClass(price ? (price > 0 ? "good" : "bad") : "same")}>{vnd(newPrice)}</b>{price ? <em>{pctLabel(price)}</em> : null}</div>
              ) : (
                <div className={styles.small}>Chọn sản phẩm ở bước 1 để đổi giá.</div>
              )}
              <div className={styles.toolbar}>
                {PRICE_QUICK.map((v) => <button key={v} type="button" className={`${styles.chip} ${price === v ? styles.chipOn : ""}`} disabled={!product} onClick={() => setPriceText(price === v ? "" : String(v))}>{pctLabel(v)}</button>)}
              </div>
              <div className={styles.wiSliderRow}>
                <input type="range" min={-50} max={100} step={1} value={Math.max(-50, Math.min(100, price ?? 0))} disabled={!product} aria-label="Đổi giá bán" onChange={(e) => setPriceText(e.target.value === "0" ? "" : e.target.value)} />
                <label className={styles.wiPct}><input id="whatif-price" className={styles.input} value={priceText} inputMode="decimal" placeholder="0" disabled={!product} aria-invalid={!priceOk} aria-label="Đổi giá bán (%)" onChange={(e) => setPriceText(e.target.value)} /><span>%</span></label>
              </div>
              <div className={styles.wiScale}><span>-50%</span><span>Giữ nguyên</span><span>+100%</span></div>
              {!priceOk && <div className={styles.neg}>Nhập số từ -90 đến 1000.</div>}
            </div>

            <div className={styles.wiCard}>
              <div className={styles.wiCardHead}><b>Giá vốn</b><span className={styles.small}>Nhập hàng được giá rẻ hơn hoặc đắt hơn?</span></div>
              {product ? <div className={styles.wiBig}>{vnd(product.unitCost)} <i aria-hidden="true">→</i> <b>{cost !== null && costOk ? vnd(cost) : "giữ nguyên"}</b></div> : <div className={styles.small}>Chọn sản phẩm ở bước 1 để đổi giá vốn.</div>}
              <label className={styles.wiPct}><input id="whatif-cost" className={styles.input} value={costText} inputMode="decimal" placeholder={toInput(product?.unitCost)} disabled={!product} aria-invalid={!costOk} aria-label="Giá vốn mỗi cái mới (đồng, để trống = giữ nguyên)" onChange={(e) => setCostText(e.target.value)} /><span>đ/cái</span></label>
              {!costOk && <div className={styles.neg}>Giá vốn phải từ 0 trở lên.</div>}
            </div>

            <div className={styles.wiCard}>
              <div className={styles.wiCardHead}><b>Quảng cáo</b><span className={styles.small}>Đổi chi phí quảng cáo của mọi kênh</span></div>
              <div className={styles.wiBig}>{ads ? <b className={toneClass(ads < 0 ? "good" : "bad")}>{pctLabel(ads)}</b> : <span className={styles.muted}>Giữ nguyên</span>}</div>
              <div className={styles.toolbar}>
                {ADS_QUICK.map((v) => <button key={v} type="button" className={`${styles.chip} ${ads === v ? styles.chipOn : ""}`} onClick={() => setAdsText(ads === v ? "" : String(v))}>{pctLabel(v)}</button>)}
              </div>
              <div className={styles.wiSliderRow}>
                <input type="range" min={-100} max={100} step={5} value={Math.max(-100, Math.min(100, ads ?? 0))} aria-label="Đổi chi phí quảng cáo" onChange={(e) => setAdsText(e.target.value === "0" ? "" : e.target.value)} />
                <label className={styles.wiPct}><input id="whatif-ads" className={styles.input} value={adsText} inputMode="decimal" placeholder="0" aria-invalid={!adsOk} aria-label="Đổi chi phí quảng cáo (%)" onChange={(e) => setAdsText(e.target.value)} /><span>%</span></label>
              </div>
              <div className={styles.wiScale}><span>-100% (tắt hết)</span><span>Giữ nguyên</span><span>+100%</span></div>
              {!adsOk && <div className={styles.neg}>Nhập số từ -100 đến 1000.</div>}
            </div>
          </div>
        </section>

        <section className={styles.wiStep}>
          <h3 className={styles.wiStepHead}><span className={styles.wiNum}>3</span>Kết quả{busy ? <span className={styles.small}> · đang tính…</span> : null}</h3>
          {!valid && <div className={styles.note}>Hãy đổi ít nhất một thứ (giá bán, giá vốn hoặc quảng cáo) ở bước 2, kết quả sẽ hiện ngay ở đây.</div>}
          {error && <div className={styles.note} role="alert">{error}</div>}

          {valid && result && storeVerdict && (
            <div className={styles.stack} style={{ opacity: busy ? 0.55 : 1 }}>
              {productResult && product && (
                <div className={styles.wiResult}>
                  <div className={styles.wiResultHead}>{product.name}</div>
                  <Verdict {...verdictOf(productResult.before.profitPerOrder, productResult.after.profitPerOrder, true)} />
                  <div className={styles.wiLabel}>Lãi mỗi đơn của sản phẩm này</div>
                  <Compare before={productResult.before.profitPerOrder} after={productResult.after.profitPerOrder} fmt={signed} />
                  {productResult.before.profit !== null && productResult.after.profit !== null && (
                    <>
                      <div className={styles.wiLabel}>Tổng lãi của sản phẩm (cộng mọi đơn)</div>
                      <Bars before={productResult.before.profit} after={productResult.after.profit} fmt={signed} />
                    </>
                  )}
                </div>
              )}

              <div className={styles.wiResult}>
                <div className={styles.wiResultHead}>Cả cửa hàng</div>
                <Verdict {...storeVerdict} />
                <div className={styles.wiLabel}>Tổng lãi</div>
                <Bars before={result.before.profit} after={result.after.profit} fmt={signed} />
                <div className={styles.wiMinis}>
                  <Mini label="Biên lãi" before={pct(result.before.margin)} after={pct(result.after.margin)} tone={toneOf(marginD === null ? null : marginD * 1000)} />
                  <Mini label="Số đơn lỗ" before={result.before.lossOrders.toLocaleString("vi-VN")} after={result.after.lossOrders.toLocaleString("vi-VN")} tone={toneOf(lossD)} />
                </div>
              </div>
              <p className={styles.small}>Giả định số đơn không đổi khi bạn đổi giá (thực tế tăng giá thường làm đơn giảm). Phí sàn được tính lại theo giá mới. Chỉ tính các đơn đã có giá vốn.</p>
            </div>
          )}
        </section>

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


/** Hộp thoại "Thử thay đổi" đã nối sẵn với việc theo dõi (chỉ gọi API việc đã làm khi hộp thoại được mở). */
export function WhatIfHost({ products, preset, onClose }: { products: ProductProfit[]; preset?: WhatIfPreset; onClose: () => void }) {
  const { data, add } = useActions();
  return <WhatIfDialog products={products} preset={preset} canTrack={!!data?.available && !!data?.editable} onTrack={async (input) => { await add(input); }} onClose={onClose} />;
}
