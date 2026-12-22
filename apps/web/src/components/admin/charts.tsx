import s from "./admin.module.css";

/** Biểu đồ vùng nhỏ bằng SVG thuần (chạy được ở server). `points` = giá trị theo ngày, `labels` tuỳ chọn (nhãn đầu/cuối). */
export function Area({ points, labels, height = 120, format = String }: { points: number[]; labels?: string[]; height?: number; format?: (n: number) => string }) {
  const W = 600;
  const H = height;
  const max = Math.max(1, ...points);
  const n = points.length;
  if (n < 2) return <div className={s.empty}>Chưa có dữ liệu</div>;
  const x = (i: number) => (i / (n - 1)) * W;
  const y = (v: number) => H - 14 - (v / max) * (H - 28);
  const line = points.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const area = `${line} L${W} ${H - 14} L0 ${H - 14} Z`;
  return (
    <svg className={s.chart} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Biểu đồ theo ngày" preserveAspectRatio="none">
      <path className={s.chartArea} d={area} />
      <path className={s.chartLine} d={line} />
      <text className={s.chartAxis} x="0" y={H - 1}>{labels?.[0] ?? ""}</text>
      <text className={s.chartAxis} x={W} y={H - 1} textAnchor="end">{labels?.[n - 1] ?? ""}</text>
      <text className={s.chartAxis} x={W} y="10" textAnchor="end">tối đa {format(max)}</text>
    </svg>
  );
}

/** Cột theo nhãn (vd doanh thu theo tháng). */
export function Bars({ items, format }: { items: { label: string; value: number }[]; format: (n: number) => string }) {
  if (!items.length) return <div className={s.empty}>Chưa có dữ liệu</div>;
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className={s.rows}>
      {items.map((i) => (
        <div key={i.label} className={s.row}>
          <span>{i.label}</span>
          <div className={s.meter}><div style={{ width: `${Math.max(2, (i.value / max) * 100)}%` }} /></div>
          <b>{format(i.value)}</b>
        </div>
      ))}
    </div>
  );
}

/** Thanh tiến độ có ngưỡng cảnh báo (≥ 70% vàng, ≥ 90% đỏ). */
export function Meter({ value, max }: { value: number; max: number }) {
  const p = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className={`${s.meter} ${p >= 90 ? s.meterBad : p >= 70 ? s.meterWarn : ""}`}>
      <div style={{ width: `${p}%` }} />
    </div>
  );
}
