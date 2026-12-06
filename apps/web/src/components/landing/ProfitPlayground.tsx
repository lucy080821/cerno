"use client";

import { useMemo, useState } from "react";
import { parseNumber } from "@/lib/google/parse-number";
import { summarize } from "@/lib/profit/order-profit";
import type { Scenario } from "@/lib/profit/simulate";
import { CUSTOM_KEY, CUSTOM_ORDERS, customOrders, sampleFee, sampleOrders, simulate, type Slip } from "@/lib/landing/sample-shop";
import { vnd } from "@/components/profit/format";
import p from "./playground.module.css";

/**
 * Công cụ "Thử thay đổi" trên trang giới thiệu: cùng ý tưởng với WhatIfDialog của app (đổi giá bán, giá vốn, quảng cáo rồi
 * xem lãi trước/sau) nhưng chạy HOÀN TOÀN trong trình duyệt trên shop mẫu hoặc trên một sản phẩm khách tự nhập.
 */

type Mode = "sample" | "custom";
type Tone = "good" | "bad" | "same";

const money = (n: number) => vnd(Math.abs(n));
const signedMoney = (n: number) => `${n < -0.5 ? "−" : n > 0.5 ? "+" : ""}${money(n)}`;
const pctText = (x: number | null) => (x === null ? "—" : `${(x * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`);
const deltaLabel = (v: number) => `${v > 0 ? "+" : ""}${v}%`;
const num = (t: string): number | null => (t.trim() === "" ? null : parseNumber(t));
const toneClass = (t: Tone) => (t === "good" ? p.good : t === "bad" ? p.bad : "");

const PRICE_QUICK = [-10, -5, 5, 10, 20];
const ADS_QUICK = [-50, -20, 20, 50];

function verdict(before: number, after: number): { tone: Tone; text: string } {
  const d = after - before;
  if (Math.abs(d) < 1) return { tone: "same", text: "Lãi mỗi đơn gần như không đổi." };
  if (before < 0 && after >= 0) return { tone: "good", text: `Hết lỗ: mỗi đơn từ lỗ ${money(before)} thành lãi ${money(after)}.` };
  if (before < 0 && after < 0) return d > 0 ? { tone: "good", text: `Vẫn lỗ nhưng bớt lỗ ${money(d)} mỗi đơn.` } : { tone: "bad", text: `Lỗ nặng hơn ${money(d)} mỗi đơn.` };
  if (after < 0) return { tone: "bad", text: `Chuyển từ lãi sang lỗ: mỗi đơn lỗ ${money(after)}.` };
  return d > 0 ? { tone: "good", text: `Lãi thêm ${money(d)} mỗi đơn.` } : { tone: "bad", text: `Lãi giảm ${money(d)} mỗi đơn.` };
}

/** Ô nhập số có đơn vị. */
function Field({ label, value, onChange, unit, placeholder, invalid, id }: { label: string; value: string; onChange: (v: string) => void; unit: string; placeholder?: string; invalid?: boolean; id: string }) {
  return (
    <label className={p.field} htmlFor={id}>
      <span className={p.fieldLabel}>{label}</span>
      <span className={`${p.input} ${invalid ? p.invalid : ""}`}>
        <input id={id} value={value} inputMode="decimal" placeholder={placeholder} aria-invalid={invalid} onChange={(e) => onChange(e.target.value)} />
        <span className={p.unit}>{unit}</span>
      </span>
    </label>
  );
}

/** Một đòn bẩy đổi theo %: nút chọn nhanh + thanh kéo + ô số. */
function PercentLever({ name, hint, value, setValue, quick, min, max, step, id, now }: {
  name: string; hint: string; value: string; setValue: (v: string) => void; quick: number[]; min: number; max: number; step: number; id: string; now: string;
}) {
  const v = num(value) ?? 0;
  return (
    <div className={`${p.lever} ${v ? p.leverOn : ""}`}>
      <div className={p.leverHead}>
        <span className={p.leverName}>{name}</span>
        <span className={p.leverNow}>{now}</span>
      </div>
      <p className={p.leverHint}>{hint}</p>
      <div className={p.chips} role="group" aria-label={name}>
        {quick.map((q) => (
          <button key={q} type="button" className={v === q ? p.chipOn : p.chip} aria-pressed={v === q} onClick={() => setValue(v === q ? "" : String(q))}>{deltaLabel(q)}</button>
        ))}
      </div>
      <div className={p.sliderRow}>
        <input type="range" className={p.range} min={min} max={max} step={step} value={Math.max(min, Math.min(max, v))} aria-label={name} onChange={(e) => setValue(e.target.value === "0" ? "" : e.target.value)} />
        <span className={p.input} style={{ width: 92 }}>
          <input id={id} value={value} inputMode="decimal" placeholder="0" aria-label={`${name} (%)`} onChange={(e) => setValue(e.target.value)} />
          <span className={p.unit}>%</span>
        </span>
      </div>
    </div>
  );
}

/** Phiếu lãi một đơn: từng khoản, cột "Hiện tại" và (khi có thay đổi) cột "Sau khi đổi". */
function Receipt({ title, before, after, changed }: { title: string; before: Slip; after: Slip; changed: boolean }) {
  const rows: Array<{ label: string; b: number; a: number; minus?: boolean; hide?: boolean }> = [
    { label: "Giá bán khách trả", b: before.price, a: after.price },
    { label: "Phí sàn", b: before.fee, a: after.fee, minus: true },
    { label: "Giá vốn", b: before.cost, a: after.cost, minus: true },
    { label: "Quảng cáo", b: before.ads, a: after.ads, minus: true },
    { label: "Mất ở đơn hoàn, hủy", b: before.returns, a: after.returns, minus: true, hide: before.returns < 1 && after.returns < 1 },
  ];
  const result = changed ? after.profit : before.profit;
  const v = changed ? verdict(before.profit, after.profit) : null;
  return (
    <div className={p.receipt}>
      <div className={p.receiptHead}>
        <span>Phiếu lãi một đơn</span>
        <b>{title}</b>
      </div>
      <table className={p.lines}>
        <thead>
          <tr><th scope="col"><span className="srOnly">Khoản</span></th><th scope="col">{changed ? "Hiện tại" : ""}</th>{changed && <th scope="col">Sau khi đổi</th>}</tr>
        </thead>
        <tbody>
          {rows.filter((r) => !r.hide).map((r) => {
            const moved = changed && Math.abs(r.a - r.b) >= 1;
            return (
              <tr key={r.label}>
                <th scope="row">{r.label}</th>
                <td className={changed ? p.old : ""}>{r.minus ? "−" : ""}{money(r.b)}</td>
                {changed && <td className={moved ? p.moved : ""}>{r.minus ? "−" : ""}{money(r.a)}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className={p.total}>
        <span>{result < 0 ? "Lỗ mỗi đơn" : "Lãi mỗi đơn"}</span>
        <b className={result < 0 ? p.bad : p.good} aria-live="polite">{signedMoney(result)}</b>
      </div>
      <div className={p.margin}>
        <span>Biên lãi</span>
        <span>{changed ? <><s>{pctText(before.margin)}</s> {pctText(after.margin)}</> : pctText(before.margin)}</span>
      </div>
      {v && <p className={`${p.verdict} ${toneClass(v.tone)}`} role="status">{v.text}</p>}
    </div>
  );
}

export function ProfitPlayground() {
  const orders = useMemo(() => sampleOrders(), []);
  const products = useMemo(() => summarize(orders).products.filter((x) => x.profitPerOrder !== null), [orders]);
  const [mode, setMode] = useState<Mode>("sample");
  const [key, setKey] = useState(() => products.find((x) => (x.profitPerOrder ?? 0) < 0)?.key ?? products[0]?.key ?? "");
  const [priceText, setPriceText] = useState("");
  const [costText, setCostText] = useState("");
  const [adsText, setAdsText] = useState("");
  const [mine, setMine] = useState({ price: "200.000", cost: "110.000", fee: "20", ads: "25.000" });

  const price = num(priceText);
  const cost = num(costText);
  const ads = num(adsText);
  const priceOk = price === null || (price >= -90 && price <= 1000);
  const costOk = cost === null || (cost >= 0 && cost <= 1e9);
  const adsOk = ads === null || (ads >= -100 && ads <= 1000);

  const myPrice = num(mine.price);
  const myCost = num(mine.cost);
  const myFee = num(mine.fee);
  const myAds = num(mine.ads);
  const mineOk = myPrice !== null && myPrice > 0 && myPrice <= 1e9 && myCost !== null && myCost >= 0 && myFee !== null && myFee >= 0 && myFee < 100 && myAds !== null && myAds >= 0;

  const activeKey = mode === "sample" ? key : CUSTOM_KEY;
  const scenario: Scenario = {
    prices: price && priceOk ? [{ key: activeKey, deltaPct: price }] : [],
    unitCosts: cost !== null && costOk ? [{ key: activeKey, unitCost: cost }] : [],
    ads: ads && adsOk ? [{ channel: "*", deltaPct: ads }] : [],
  };
  const changed = !!(scenario.prices!.length || scenario.unitCosts!.length || scenario.ads!.length);

  const custom = useMemo(
    () => (mineOk ? customOrders({ price: myPrice!, unitCost: myCost!, feeRate: myFee! / 100, adPerOrder: myAds! }) : null),
    [mineOk, myPrice, myCost, myFee, myAds],
  );
  const sim = useMemo(() => {
    if (mode === "sample") return simulate(orders, key, scenario, sampleFee);
    return custom ? simulate(custom.orders, CUSTOM_KEY, scenario, custom.fee) : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, orders, key, custom, priceText, costText, adsText]);

  const before = sim?.before.slip ?? null;
  const after = sim?.after.slip ?? null;
  const product = sim?.before.product;
  const avgPrice = product?.avgPrice ?? null;
  const unitCost = product?.unitCost ?? null;
  const newPrice = avgPrice !== null && price && priceOk ? avgPrice * (1 + price / 100) : null;

  function reset() {
    setPriceText("");
    setCostText("");
    setAdsText("");
  }
  function pick(k: string) {
    setKey(k);
    reset();
  }

  const storeTone: Tone = sim && changed ? (sim.after.profit - sim.before.profit > 1 ? "good" : sim.after.profit - sim.before.profit < -1 ? "bad" : "same") : "same";

  return (
    <div className={p.bench}>
      <div className={p.controls}>
        <div className={p.tabs} role="tablist" aria-label="Dữ liệu để thử">
          <button type="button" role="tab" aria-selected={mode === "sample"} className={mode === "sample" ? p.tabOn : p.tab} onClick={() => { setMode("sample"); reset(); }}>Shop mẫu</button>
          <button type="button" role="tab" aria-selected={mode === "custom"} className={mode === "custom" ? p.tabOn : p.tab} onClick={() => { setMode("custom"); reset(); }}>Nhập số của tôi</button>
        </div>

        {mode === "sample" ? (
          <fieldset className={p.group}>
            <legend>Chọn một sản phẩm của shop mẫu</legend>
            <ul className={p.products}>
              {products.map((x) => {
                const v = x.profitPerOrder ?? 0;
                return (
                  <li key={x.key}>
                    <button type="button" className={x.key === key ? p.productOn : p.product} aria-pressed={x.key === key} onClick={() => pick(x.key)}>
                      <span className={p.productName}>{x.name}</span>
                      <span className={`${p.productProfit} ${v < 0 ? p.bad : v < 10_000 ? p.thin : p.good}`}>{signedMoney(v)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className={p.groupNote}>{`Số bên phải là lãi mỗi đơn hiện tại, tính trên ${orders.length.toLocaleString("vi-VN")} đơn Shopee và TikTok Shop trong 30 ngày.`}</p>
          </fieldset>
        ) : (
          <fieldset className={p.group}>
            <legend>Một sản phẩm của bạn</legend>
            <div className={p.mine}>
              <Field id="pg-my-price" label="Giá bán" unit="đồng" value={mine.price} invalid={myPrice === null || myPrice <= 0} onChange={(v) => setMine({ ...mine, price: v })} />
              <Field id="pg-my-cost" label="Giá vốn" unit="đồng" value={mine.cost} invalid={myCost === null || myCost < 0} onChange={(v) => setMine({ ...mine, cost: v })} />
              <Field id="pg-my-fee" label="Tổng phí sàn" unit="%" value={mine.fee} invalid={myFee === null || myFee < 0 || myFee >= 100} onChange={(v) => setMine({ ...mine, fee: v })} />
              <Field id="pg-my-ads" label="Quảng cáo mỗi đơn" unit="đồng" value={mine.ads} invalid={myAds === null || myAds < 0} onChange={(v) => setMine({ ...mine, ads: v })} />
            </div>
            <p className={p.groupNote}>Phí sàn Shopee và TikTok Shop thường khoảng 18 đến 25% giá bán (hoa hồng ngành hàng cộng phí giao dịch). Số bạn nhập chỉ nằm trong trình duyệt.</p>
          </fieldset>
        )}

        <fieldset className={p.group}>
          <legend>Thử thay đổi</legend>
          <PercentLever id="pg-price" name="Giá bán" hint="Tăng hoặc giảm so với giá đang bán" value={priceText} setValue={setPriceText} quick={PRICE_QUICK} min={-50} max={100} step={1}
            now={newPrice !== null && avgPrice !== null ? `${money(avgPrice)} thành ${money(newPrice)}` : "Giữ nguyên"} />
          <div className={`${p.lever} ${cost !== null ? p.leverOn : ""}`}>
            <div className={p.leverHead}>
              <span className={p.leverName}>Giá vốn</span>
              <span className={p.leverNow}>{cost !== null && costOk && unitCost !== null ? `${money(unitCost)} thành ${money(cost)}` : "Giữ nguyên"}</span>
            </div>
            <p className={p.leverHint}>Nhập được hàng rẻ hơn hoặc đắt hơn? Để trống nếu giữ nguyên.</p>
            <span className={`${p.input} ${costOk ? "" : p.invalid}`} style={{ maxWidth: 220 }}>
              <input id="pg-cost" value={costText} inputMode="decimal" placeholder={unitCost !== null ? Math.round(unitCost).toLocaleString("vi-VN") : ""} aria-label="Giá vốn mới mỗi cái (đồng)" aria-invalid={!costOk} onChange={(e) => setCostText(e.target.value)} />
              <span className={p.unit}>đ/cái</span>
            </span>
          </div>
          <PercentLever id="pg-ads" name="Quảng cáo" hint="Đổi chi phí quảng cáo của mọi kênh" value={adsText} setValue={setAdsText} quick={ADS_QUICK} min={-100} max={100} step={5}
            now={ads ? deltaLabel(ads) : "Giữ nguyên"} />
          {changed && <button type="button" className={p.reset} onClick={reset}>Đặt lại</button>}
        </fieldset>
      </div>

      <div className={p.result}>
        {before && after ? (
          <Receipt title={mode === "sample" ? (product?.name ?? "") : "Sản phẩm của tôi"} before={before} after={after} changed={changed} />
        ) : (
          <div className={p.receipt}><p className={p.empty}>Nhập giá bán, giá vốn, phí sàn dưới 100% và quảng cáo để xem lãi mỗi đơn.</p></div>
        )}
        {sim && (
          mode === "sample" ? (
            <dl className={p.store}>
              <div><dt>Lãi cả shop trong 30 ngày</dt><dd className={toneClass(storeTone)}>{changed ? <><s>{signedMoney(sim.before.profit)}</s> {signedMoney(sim.after.profit)}</> : signedMoney(sim.before.profit)}</dd></div>
              <div><dt>Biên lãi</dt><dd>{changed ? <><s>{pctText(sim.before.margin)}</s> {pctText(sim.after.margin)}</> : pctText(sim.before.margin)}</dd></div>
              <div><dt>Số đơn lỗ</dt><dd>{changed ? <><s>{sim.before.loss}</s> {sim.after.loss}</> : sim.before.loss}</dd></div>
            </dl>
          ) : (
            <dl className={p.store}>
              <div><dt>{`Lãi của ${CUSTOM_ORDERS} đơn`}</dt><dd className={toneClass(storeTone)}>{changed ? <><s>{signedMoney(sim.before.profit)}</s> {signedMoney(sim.after.profit)}</> : signedMoney(sim.before.profit)}</dd></div>
            </dl>
          )
        )}
        <p className={p.assume}>Giả định số đơn không đổi khi đổi giá. Phí sàn tính lại theo giá mới. Trong Cerno, phép thử này chạy trên đơn hàng thật của bạn.</p>
      </div>
    </div>
  );
}
