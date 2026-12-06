"use client";

import { useEffect, useMemo, useState } from "react";
import { parseNumber } from "@/lib/google/parse-number";
import type { ActionInput, ActionPlan, ActionKind, MeasureDays } from "@/lib/profit/actions";
import { MEASURE_DAYS, DEFAULT_MEASURE_DAYS } from "@/lib/profit/actions";
import { simulateScenario, useActions, type ScenarioBody, type ScenarioResponse } from "@/lib/profit/actions-api";
import { useDialog } from "@/components/ui/DialogProvider";
import { showPlanLimit } from "@/lib/upgrade";
import type { ScenarioSpecT } from "@/lib/profit/scenarios";
import { ScenarioError, useScenarios, type SavedScenario } from "@/lib/profit/scenarios-api";
import type { ProductProfit } from "@/lib/profit/order-profit";
import { pct, signed, vnd } from "./format";
import styles from "./profit.module.css";
import w from "./whatif.module.css";

const NO_PRODUCT = "";
const toInput = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(Math.round(n)));

/** Kịch bản đã lưu của workspace (từ `useScenarios`), truyền vào hộp thoại. Thiếu migration 0033 thì `available` = false. */
export interface ScenarioLibrary {
  available: boolean;
  editable: boolean;
  items: SavedScenario[];
  save: (name: string, spec: ScenarioSpecT) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

export interface WhatIfPreset {
  /** Khoá sản phẩm chọn sẵn (`ProductProfit.key`). */
  key?: string | null;
  /** Mức đổi giá (%) điền sẵn. */
  deltaPct?: number;
}

type Tone = "good" | "bad" | "same";
const toneOf = (d: number | null): Tone => (d === null || Math.abs(d) < 1 ? "same" : d > 0 ? "good" : "bad");
const toneClass = (t: Tone) => (t === "good" ? w.good : t === "bad" ? w.bad : w.same);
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

/** Biểu tượng nét mảnh (16px) cho tiêu đề và từng đòn bẩy. */
function Icon({ name }: { name: "sliders" | "tag" | "box" | "megaphone" | "close" }) {
  const d = {
    sliders: "M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M16 4v4M10 10v4M18 16v4",
    tag: "M3 12V4h8l10 10-8 8L3 12Zm5-4.5h.01",
    box: "M3 7.5 12 3l9 4.5v9L12 21l-9-4.5v-9Zm0 0 9 4.5m0 0 9-4.5M12 12v9",
    megaphone: "M3 10v4h3l7 4V6L6 10H3Zm14-2a5 5 0 0 1 0 8",
    close: "M6 6l12 12M18 6 6 18",
  }[name];
  return (
    <svg width={name === "close" ? 16 : 17} height={name === "close" ? 16 : 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** Hai ô "Hiện tại" → "Sau khi đổi", số lớn, ô sau tô xanh/đỏ theo kết quả. */
function Compare({ before, after, fmt, higherIsBetter = true }: { before: number | null; after: number | null; fmt: (n: number | null) => string; higherIsBetter?: boolean }) {
  const d = before === null || after === null ? null : (after - before) * (higherIsBetter ? 1 : -1);
  const tone = toneOf(d === null ? null : Math.abs(after! - before!) < 1e-9 ? 0 : d);
  return (
    <div className={w.compare}>
      <div className={w.box}><span className={w.label}>Hiện tại</span><b>{fmt(before)}</b></div>
      <span className={w.arrow} aria-hidden="true">→</span>
      <div className={`${w.box} ${toneClass(tone)}`}><span className={w.label}>Sau khi đổi</span><b>{fmt(after)}</b></div>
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
    <div>
      <div className={w.barHead}><span>{label}</span><b className={v < 0 ? w.bad : undefined}>{fmt(v)}</b></div>
      <div className={w.track}><span className={`${w.bar} ${cls}`} style={bar(v)} /><span className={w.zero} style={{ left: `${zero}%` }} /></div>
    </div>
  );
  return (
    <div className={w.bars}>
      {row("Hiện tại", before, w.barBefore)}
      {row("Sau khi đổi", after, after >= 0 ? w.barGood : w.barBad)}
    </div>
  );
}

function Verdict({ tone, text }: { tone: Tone; text: string }) {
  return (
    <div className={`${w.verdict} ${toneClass(tone)}`} role="status">
      <span className={w.verdictIcon} aria-hidden="true">{tone === "good" ? "↑" : tone === "bad" ? "↓" : "="}</span>
      <span>{text}</span>
    </div>
  );
}

/** Một dòng chỉ số: tên, hiện tại, sau khi đổi (tô màu theo kết quả). */
function MetricRow({ label, before, after, tone }: { label: string; before: string; after: string; tone: Tone }) {
  return <tr><td>{label}</td><td>{before}</td><td><b className={toneClass(tone)}>{after}</b></td></tr>;
}

/**
 * "Thử thay đổi": kéo giá bán, nhập giá vốn mới hoặc đổi quảng cáo rồi xem lãi trước/sau (mô phỏng chỉ đọc, `POST /api/profit/simulate`).
 * Giả định số đơn không đổi. Nếu bạn đã đổi thật trên sàn, bấm "Theo dõi thay đổi này" để Cerno đo lại sau vài ngày.
 */
export function WhatIfDialog({ products, preset, canTrack, onTrack, onClose, library }: {
  products: ProductProfit[];
  preset?: WhatIfPreset;
  library?: ScenarioLibrary;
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
  const [savedId, setSavedId] = useState("");
  const dialog = useDialog();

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

  /** Mở một kịch bản đã lưu: điền lại sản phẩm và các ô đổi; kết quả được tính lại trên dữ liệu hiện tại. */
  function openSaved(id: string) {
    setSavedId(id);
    const s = library?.items.find((x) => x.id === id);
    if (!s) return;
    setKey(s.spec.key);
    setPriceText(s.spec.deltaPct != null ? String(s.spec.deltaPct) : "");
    setCostText(s.spec.unitCost != null ? String(s.spec.unitCost) : "");
    setAdsText(s.spec.adsDeltaPct != null ? String(s.spec.adsDeltaPct) : "");
  }

  async function saveScenario() {
    if (!product || !library) return;
    const name = await dialog.prompt({
      label: "Tên kịch bản",
      defaultValue: `${product.name} ${priceText.trim() ? pctLabel(price ?? 0) : ""}`.trim(),
      maxLength: 120,
      validate: (v: string) => (v.trim() ? null : "Đặt tên cho kịch bản"),
    });
    if (!name) return;
    setError("");
    try {
      await library.save(name.trim(), {
        key: product.key,
        productName: product.name,
        deltaPct: price !== null && price !== 0 && priceOk ? price : null,
        unitCost: cost !== null && costOk ? cost : null,
        adsDeltaPct: hasAds && adsOk ? ads : null,
      });
    } catch (e) {
      if (e instanceof ScenarioError && e.planLimit) return void (await showPlanLimit(dialog, e.message));
      setError(e instanceof Error ? e.message : "Không lưu được kịch bản.");
    }
  }

  async function removeSaved() {
    if (!library || !savedId) return;
    const ok = await dialog.confirm({ title: "Xoá kịch bản này?", message: "Kịch bản đã lưu sẽ mất. Dữ liệu đơn hàng không bị ảnh hưởng.", confirmText: "Xoá", tone: "danger" });
    if (!ok) return;
    try {
      await library.remove(savedId);
      setSavedId("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không xoá được kịch bản.");
    }
  }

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

  const priceTone: Tone = price ? (price > 0 ? "good" : "bad") : "same";
  const adsTone: Tone = ads ? (ads < 0 ? "good" : "bad") : "same";
  const costTone: Tone = cost !== null && costOk && product?.unitCost != null ? toneOf(product.unitCost - cost) : "same";

  return (
    <div className={styles.overlay} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={w.modal} role="dialog" aria-modal="true" aria-label="Thử thay đổi">
        <header className={w.head}>
          <span className={w.headIcon}><Icon name="sliders" /></span>
          <div className={w.headText}>
            <h2 className={w.title}>Thử thay đổi</h2>
            <div className={w.subtitle}>Thử trước xem lãi thay đổi thế nào khi bạn đổi giá bán, giá vốn hoặc quảng cáo.</div>
          </div>
          <span className={w.tag}>Chỉ mô phỏng, không đổi dữ liệu trên sàn</span>
          <button type="button" className={w.close} aria-label="Đóng" onClick={onClose}><Icon name="close" /></button>
        </header>

        <div className={w.body}>
          <div className={w.left}>
            {library?.available && library.items.length > 0 && (
              <div className={w.savedRow}>
                <select className={w.select} aria-label="Kịch bản đã lưu" value={savedId} onChange={(e) => openSaved(e.target.value)}>
                  <option value="">Mở kịch bản đã lưu…</option>
                  {library.items.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
                {savedId && library.editable && <button type="button" className={w.btn} onClick={() => void removeSaved()}>Xoá</button>}
              </div>
            )}
            <section className={w.section}>
              <h3 className={w.secHead}><span className={w.secNum}>1</span>Sản phẩm</h3>
              <select id="whatif-product" className={w.select} value={key} aria-label="Sản phẩm" onChange={(e) => setKey(e.target.value)}>
                <option value={NO_PRODUCT}>Không chọn sản phẩm (chỉ đổi quảng cáo)</option>
                {choices.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
              </select>
              {product && (
                <div className={w.facts}>
                  <div><span className={w.label}>Giá bán trung bình</span><b className={w.value}>{vnd(product.avgPrice)}</b></div>
                  <div><span className={w.label}>Giá vốn mỗi cái</span><b className={w.value}>{vnd(product.unitCost)}</b></div>
                  <div><span className={w.label}>Lãi mỗi đơn hiện tại</span><b className={`${w.value} ${(product.profitPerOrder ?? 0) < 0 ? w.bad : w.good}`}>{signed(product.profitPerOrder)}</b></div>
                </div>
              )}
            </section>

            <section className={w.section}>
              <h3 className={w.secHead}><span className={w.secNum}>2</span>Thay đổi muốn thử</h3>

              <div className={`${w.lever} ${price ? w.leverOn : ""}`}>
                <div className={w.leverHead}>
                  <span className={w.leverIcon}><Icon name="tag" /></span>
                  <div><div className={w.leverName}>Giá bán</div><div className={w.leverHint}>Tăng hoặc giảm so với giá hiện tại</div></div>
                  <div className={w.leverChange}>
                    {!product ? <span className={w.leverIdle}>Chọn sản phẩm trước</span>
                      : price ? <><span className={w.leverFrom}>{vnd(product.avgPrice)} →</span><b className={`${w.leverTo} ${toneClass(priceTone)}`}>{vnd(newPrice)}<span className={`${w.delta} ${toneClass(priceTone)}`}>{pctLabel(price)}</span></b></>
                      : <span className={w.leverIdle}>Giữ nguyên</span>}
                  </div>
                </div>
                <div className={w.controls}>
                  <div className={w.segment} role="group" aria-label="Mức đổi giá nhanh">
                    {PRICE_QUICK.map((v) => <button key={v} type="button" className={price === v ? w.segOn : ""} aria-pressed={price === v} disabled={!product} onClick={() => setPriceText(price === v ? "" : String(v))}>{pctLabel(v)}</button>)}
                  </div>
                </div>
                <div className={w.sliderRow}>
                  <div className={w.slider}>
                    <input type="range" min={-50} max={100} step={1} value={Math.max(-50, Math.min(100, price ?? 0))} disabled={!product} aria-label="Đổi giá bán" onChange={(e) => setPriceText(e.target.value === "0" ? "" : e.target.value)} />
                    <div className={w.scale}><span>-50%</span><span>Giữ nguyên</span><span>+100%</span></div>
                  </div>
                  <label className={w.field}><input id="whatif-price" value={priceText} inputMode="decimal" placeholder="0" disabled={!product} aria-invalid={!priceOk} aria-label="Đổi giá bán (%)" onChange={(e) => setPriceText(e.target.value)} /><span className={w.unit}>%</span></label>
                </div>
                {!priceOk && <div className={w.err}>Nhập số từ -90 đến 1000.</div>}
              </div>

              <div className={`${w.lever} ${cost !== null ? w.leverOn : ""}`}>
                <div className={w.leverHead}>
                  <span className={w.leverIcon}><Icon name="box" /></span>
                  <div><div className={w.leverName}>Giá vốn</div><div className={w.leverHint}>Nhập hàng được giá rẻ hơn hoặc đắt hơn?</div></div>
                  <div className={w.leverChange}>
                    {!product ? <span className={w.leverIdle}>Chọn sản phẩm trước</span>
                      : cost !== null && costOk ? <><span className={w.leverFrom}>{vnd(product.unitCost)} →</span><b className={`${w.leverTo} ${toneClass(costTone)}`}>{vnd(cost)}</b></>
                      : <span className={w.leverIdle}>Giữ nguyên</span>}
                  </div>
                </div>
                <div className={w.controls}>
                  <label className={w.field} style={{ width: 200 }}><input id="whatif-cost" value={costText} inputMode="decimal" placeholder={toInput(product?.unitCost)} disabled={!product} aria-invalid={!costOk} aria-label="Giá vốn mỗi cái mới (đồng, để trống = giữ nguyên)" onChange={(e) => setCostText(e.target.value)} /><span className={w.unit}>đ/cái</span></label>
                  <span className={w.muted}>Để trống nếu giữ nguyên</span>
                </div>
                {!costOk && <div className={w.err}>Giá vốn phải từ 0 trở lên.</div>}
              </div>

              <div className={`${w.lever} ${ads ? w.leverOn : ""}`}>
                <div className={w.leverHead}>
                  <span className={w.leverIcon}><Icon name="megaphone" /></span>
                  <div><div className={w.leverName}>Quảng cáo</div><div className={w.leverHint}>Đổi chi phí quảng cáo của mọi kênh</div></div>
                  <div className={w.leverChange}>
                    {ads ? <b className={`${w.leverTo} ${toneClass(adsTone)}`}>{pctLabel(ads)}</b> : <span className={w.leverIdle}>Giữ nguyên</span>}
                  </div>
                </div>
                <div className={w.controls}>
                  <div className={w.segment} role="group" aria-label="Mức đổi quảng cáo nhanh">
                    {ADS_QUICK.map((v) => <button key={v} type="button" className={ads === v ? w.segOn : ""} aria-pressed={ads === v} onClick={() => setAdsText(ads === v ? "" : String(v))}>{pctLabel(v)}</button>)}
                  </div>
                </div>
                <div className={w.sliderRow}>
                  <div className={w.slider}>
                    <input type="range" min={-100} max={100} step={5} value={Math.max(-100, Math.min(100, ads ?? 0))} aria-label="Đổi chi phí quảng cáo" onChange={(e) => setAdsText(e.target.value === "0" ? "" : e.target.value)} />
                    <div className={w.scale}><span>-100% (tắt hết)</span><span>Giữ nguyên</span><span>+100%</span></div>
                  </div>
                  <label className={w.field}><input id="whatif-ads" value={adsText} inputMode="decimal" placeholder="0" aria-invalid={!adsOk} aria-label="Đổi chi phí quảng cáo (%)" onChange={(e) => setAdsText(e.target.value)} /><span className={w.unit}>%</span></label>
                </div>
                {!adsOk && <div className={w.err}>Nhập số từ -100 đến 1000.</div>}
              </div>
            </section>
          </div>

          <div className={w.right}>
            <section className={w.section}>
              <h3 className={w.secHead}>
                <span className={w.secNum}>3</span>Kết quả mô phỏng
                {busy && <span className={w.secAside}><span className={w.dot} />Đang tính…</span>}
              </h3>
              {error && <div className={w.alert} role="alert">{error}</div>}
              {!valid && (
                <div className={w.empty}>
                  <b>Chưa có thay đổi nào</b>
                  <span>Đổi giá bán, giá vốn hoặc quảng cáo ở bên trái, kết quả sẽ hiện ngay ở đây.</span>
                </div>
              )}
              {valid && !result && !error && <div className={w.empty}><span className={w.dot} />Đang tính…</div>}

              {valid && result && storeVerdict && (
                <>
                  {productResult && product && (
                    <div className={w.card} style={{ opacity: busy ? 0.55 : 1 }}>
                      <div className={w.cardHead}><span className={w.cardTitle} data-i18n-skip>{product.name}</span><span className={w.cardKind}>Sản phẩm</span></div>
                      <Verdict {...verdictOf(productResult.before.profitPerOrder, productResult.after.profitPerOrder, true)} />
                      <div className={w.metricLabel}>Lãi mỗi đơn</div>
                      <Compare before={productResult.before.profitPerOrder} after={productResult.after.profitPerOrder} fmt={signed} />
                      {productResult.before.profit !== null && productResult.after.profit !== null && (
                        <>
                          <div className={w.metricLabel}>Tổng lãi của sản phẩm (cộng mọi đơn)</div>
                          <Bars before={productResult.before.profit} after={productResult.after.profit} fmt={signed} />
                        </>
                      )}
                    </div>
                  )}

                  <div className={w.card} style={{ opacity: busy ? 0.55 : 1 }}>
                    <div className={w.cardHead}><span className={w.cardTitle}>Cả cửa hàng</span></div>
                    <Verdict {...storeVerdict} />
                    <div className={w.metricLabel}>Tổng lãi</div>
                    <Bars before={result.before.profit} after={result.after.profit} fmt={signed} />
                    <table className={w.table}>
                      <thead><tr><th>Chỉ số</th><th>Hiện tại</th><th>Sau khi đổi</th></tr></thead>
                      <tbody>
                        <MetricRow label="Biên lãi" before={pct(result.before.margin)} after={pct(result.after.margin)} tone={toneOf(marginD === null ? null : marginD * 1000)} />
                        <MetricRow label="Số đơn lỗ" before={result.before.lossOrders.toLocaleString("vi-VN")} after={result.after.lossOrders.toLocaleString("vi-VN")} tone={toneOf(lossD)} />
                      </tbody>
                    </table>
                  </div>
                  <p className={w.assume}>Giả định số đơn không đổi khi bạn đổi giá (thực tế tăng giá thường làm đơn giảm). Phí sàn được tính lại theo giá mới. Chỉ tính các đơn đã có giá vốn.</p>
                </>
              )}
            </section>
          </div>
        </div>

        <footer className={w.foot}>
          {tracking ? (
            <div className={w.track2}>
              <span className={w.muted}>Đo lại sau</span>
              <div className={w.segment} role="group" aria-label="Đo lại sau">
                {MEASURE_DAYS.map((d) => <button key={d} type="button" className={days === d ? w.segOn : ""} aria-pressed={days === d} onClick={() => setDays(d)}>{`${d} ngày`}</button>)}
              </div>
              <input value={note} maxLength={300} placeholder="Ghi chú ngắn về việc bạn đã làm (không bắt buộc)" aria-label="Ghi chú" onChange={(e) => setNote(e.target.value)} />
              <button type="button" className={w.btn} disabled={saving} onClick={() => setTracking(false)}>Hủy</button>
              <button type="button" className={w.primary} disabled={saving} onClick={() => void track()}>{saving ? "Đang lưu…" : "Lưu và theo dõi"}</button>
            </div>
          ) : (
            <>
              <span className={`${w.footNote} ${saved ? w.ok : ""}`}>
                {saved
                  ? `Đã lưu. Cerno sẽ đo lại sau ${days} ngày và hiện kết quả ở tab "Đã làm" của trang Việc cần làm.`
                  : valid && result && canTrack
                    ? "Bạn đã đổi thật trên sàn? Cerno so sánh lãi trước và sau hôm nay, không khẳng định nguyên nhân."
                    : "Mô phỏng tính trên toàn bộ đơn hàng đã có giá vốn."}
              </span>
              <button type="button" className={w.btn} onClick={onClose}>Đóng</button>
              {valid && result && product && library?.available && library.editable && <button type="button" className={w.btn} onClick={() => void saveScenario()}>Lưu kịch bản</button>}
              {valid && result && canTrack && !saved && <button type="button" className={w.primary} onClick={() => setTracking(true)}>Theo dõi thay đổi này</button>}
            </>
          )}
        </footer>
      </div>
    </div>
  );
}

/** Hộp thoại "Thử thay đổi" đã nối sẵn với việc theo dõi (chỉ gọi API việc đã làm khi hộp thoại được mở). */
export function WhatIfHost({ products, preset, onClose }: { products: ProductProfit[]; preset?: WhatIfPreset; onClose: () => void }) {
  const { data, add } = useActions();
  const lib = useScenarios();
  const library: ScenarioLibrary | undefined = lib.data
    ? { available: lib.data.available, editable: lib.data.editable, items: lib.data.scenarios, save: lib.save, remove: lib.remove }
    : undefined;
  return <WhatIfDialog products={products} preset={preset} canTrack={!!data?.available && !!data?.editable} onTrack={async (input) => { await add(input); }} onClose={onClose} library={library} />;
}
