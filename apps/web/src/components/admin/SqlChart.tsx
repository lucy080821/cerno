"use client";

import { useEffect, useRef, useState } from "react";
import * as echarts from "echarts/core";
import { BarChart, LineChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import { numericColumns, type SqlResult } from "@/lib/admin/sql";
import q from "./sql.module.css";

echarts.use([BarChart, LineChart, GridComponent, TooltipComponent, SVGRenderer]);

const MAX_POINTS = 500;
const label = (v: unknown) => (v === null ? "null" : typeof v === "string" ? v.replace(/^(\d{4}-\d\d-\d\d)T00:00:00(\+07:00)?$/, "$1") : JSON.stringify(v));

/** Biểu đồ nhanh: một cột làm nhãn, một cột số làm giá trị (một dãy, một trục). */
export function SqlChart({ result }: { result: SqlResult }) {
  const nums = numericColumns(result.columns, result.rows);
  const [type, setType] = useState<"bar" | "line">("bar");
  const [x, setX] = useState(() => Math.max(0, result.columns.findIndex((_, i) => !nums.includes(i))));
  const [y, setY] = useState(() => nums.find((i) => i !== x) ?? nums[0] ?? -1);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!box.current || y < 0) return;
    const chart = echarts.init(box.current, undefined, { renderer: "svg" });
    const rows = result.rows.slice(0, MAX_POINTS);
    const ink = "#a3a3a3";
    chart.setOption({
      animation: false,
      textStyle: { fontFamily: "inherit" },
      grid: { left: 12, right: 16, top: 16, bottom: 8, containLabel: true },
      tooltip: { trigger: "axis", renderMode: "richText", axisPointer: { type: type === "bar" ? "shadow" : "line" }, backgroundColor: "#262626", borderWidth: 0, textStyle: { color: "#fafafa" } },
      xAxis: { type: "category", data: rows.map((r) => label(r[x])), axisLabel: { color: ink, width: 110, overflow: "truncate" }, axisLine: { lineStyle: { color: "#383838" } }, axisTick: { show: false } },
      yAxis: { type: "value", axisLabel: { color: ink }, splitLine: { lineStyle: { color: "#242424" } } },
      series: [{ type, name: result.columns[y], data: rows.map((r) => r[y] as number | null), color: "#3987e5", barMaxWidth: 28, itemStyle: type === "bar" ? { borderRadius: [4, 4, 0, 0] } : undefined, lineStyle: { width: 2 }, symbolSize: 8, showSymbol: rows.length < 40 }],
    });
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(box.current);
    return () => {
      ro.disconnect();
      chart.dispose();
    };
  }, [result, type, x, y]);
  if (y < 0) return <p className={q.empty}>Kết quả chưa có cột số nào để vẽ.</p>;
  const pick = (name: string, value: number, set: (n: number) => void, options: number[]) => (
    <label>{name}<select value={value} onChange={(e) => set(Number(e.target.value))} data-i18n-skip>{options.map((i) => <option key={i} value={i}>{result.columns[i]}</option>)}</select></label>
  );
  return (
    <div className={q.chartWrap}>
      <div className={q.chartBar}>
        <label>Kiểu<select value={type} onChange={(e) => setType(e.target.value as "bar" | "line")}><option value="bar">Cột</option><option value="line">Đường</option></select></label>
        {pick("Nhãn", x, setX, result.columns.map((_, i) => i))}
        {pick("Giá trị", y, setY, nums)}
        {result.rows.length > MAX_POINTS ? <span>{`Chỉ vẽ ${MAX_POINTS} dòng đầu.`}</span> : null}
      </div>
      <div ref={box} className={q.chart} role="img" aria-label="Biểu đồ kết quả" />
    </div>
  );
}
