"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ErrorBox, Loading } from "@/components/profit/Shared";
import { Card, Kpi } from "@/components/profit/Shared";
import { dayText } from "@/components/profit/format";
import profit from "@/components/profit/profit.module.css";
import { useShell } from "@/lib/shell/store";
import { headlines, type Insight, type InsightReport } from "@/lib/verticals/insights";
import { AdVerdictCard } from "./AdVerdictCard";
import { AdScaleCard } from "./AdScaleCard";
import { BLOCK_TITLE, BlockView, Sparkline, SPARK_FOR, blockKey, derivedCharts, isChartBlock } from "./InsightCharts";
import { INSIGHT_COPY, type InsightVertical } from "./insight-copy";
import { askAboutInsight, insightText, noteText, THEME_ORDER, THEME_TITLE, TILE_LABEL, tileView } from "./insight-text";
import styles from "./insights.module.css";

export interface Payload {
  reports: { sourceId: string; sourceName: string; report: InsightReport }[];
}

const TONE: Record<Insight["tone"], { label: string; badge: string }> = {
  good: { label: "Tích cực", badge: "bPos" },
  warn: { label: "Cần chú ý", badge: "bWarn" },
  info: { label: "Ghi nhận", badge: "" },
};

/** Nhận định được gom thành nhóm theo sắc thái, nhóm cần chú ý đứng đầu. */
const TONE_GROUPS: { tone: Insight["tone"]; icon: string; desc: string }[] = [
  { tone: "warn", icon: "!", desc: "Điều đang làm mất tiền hoặc kéo số liệu đi xuống" },
  { tone: "good", icon: "✓", desc: "Điểm sáng nên phát huy thêm" },
  { tone: "info", icon: "i", desc: "Thông tin để bạn tham khảo" },
];

function InsightCard({ insight }: { insight: Insight }) {
  const askAi = useShell((st) => st.askAi);
  const x = insightText(insight);
  const tone = TONE[insight.tone];
  return (
    <div className={styles.insight}>
      <div className={styles.insightHead}>
        <span className={styles.themeChip}>{THEME_TITLE[insight.theme]}</span>
        <b>{x.title}</b>
      </div>
      <div className={styles.detail}>
        {x.detail.map((line, i) => (
          <span key={i}>{line}{" "}</span>
        ))}
      </div>
      <div className={styles.tryIt}><b>Nên thử: </b>{x.tryIt}</div>
      <div className={styles.insightFoot}>
        <button type="button" className={styles.askBtn} onClick={() => askAi(askAboutInsight(insight))}>Hỏi AI về điều này</button>
      </div>
    </div>
  );
}

/**
 * Trang Phân tích kênh của subdomain mạng xã hội: rút ra từ số liệu đã tải những điều đáng biết (xu hướng, nội dung nào hiệu quả,
 * nên đăng khi nào, nền tảng nào đáng đầu tư) kèm việc nên thử. Mọi con số tính bằng công thức cố định (không dùng AI) nên kiểm chứng được.
 */
export function InsightsView({ vertical = "social" }: { vertical?: InsightVertical }) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/vertical/insights?vertical=${vertical}`, { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) setError(json.error ?? "Không tải được phân tích.");
      else {
        setData(json as Payload);
        setError("");
      }
    } catch {
      setError("Lỗi mạng, thử lại sau.");
    }
  }, [vertical]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!data && !error) return <Loading />;
  if (!data) return <ErrorBox message={error} retry={() => void load()} />;

  return <InsightsBody data={data} vertical={vertical} />;
}

/** Phần hiển thị (tách khỏi việc tải dữ liệu để kiểm thử và chụp giao diện bằng dữ liệu giả). */
export function InsightsBody({ data, vertical = "social" }: { data: Payload; vertical?: InsightVertical }) {
  const [active, setActive] = useState(0);
  const copy = INSIGHT_COPY[vertical];
  if (data.reports.length === 0) {
    return (
      <div className={profit.empty}>
        <b style={{ color: "var(--text)", fontSize: "1.05rem" }}>{copy.emptyTitle}</b>
        <span>{copy.emptyBody}</span>
        <Link href="/sources" className={`${profit.btn} ${profit.primary}`}>{copy.emptyCta}</Link>
      </div>
    );
  }

  const cur = data.reports[Math.min(active, data.reports.length - 1)]!;
  const { report } = cur;
  const top = headlines(report.insights, 3);
  const topIds = new Set(top.map((i) => i.id));
  const rest = report.insights.filter((i) => !topIds.has(i.id));
  const chartBlocks = report.blocks.filter(isChartBlock);
  const detailBlocks = report.blocks.filter((b) => !isChartBlock(b) && b.type !== "ad_verdict" && b.type !== "ad_scale");
  const scaleBlock = report.blocks.find((b) => b.type === "ad_scale");
  const verdictBlock = report.blocks.find((b) => b.type === "ad_verdict");
  const campaignRows = report.blocks.find((b) => b.type === "campaigns");
  const derived = derivedCharts(report.blocks);

  return (
    <div className={profit.stack}>
      {data.reports.length > 1 && (
        <div className={styles.tabs}>
          {data.reports.map((r, i) => (
            <button key={r.sourceId} type="button" className={`${profit.chip} ${i === active ? profit.chipOn : ""}`} onClick={() => setActive(i)} data-i18n-skip>{r.sourceName}</button>
          ))}
        </div>
      )}
      <div className={profit.small}>
        <span data-i18n-skip>{cur.sourceName}</span>
        {report.profile === "youtube" ? " · Tính đến hôm nay" : ` · Dữ liệu đến ngày ${dayText(report.asOf)}`}
      </div>

      {report.notes.map((n, i) => (
        <div key={i} className={profit.note}>{noteText(n)}</div>
      ))}

      {report.tiles.length > 0 && (
        <div className={profit.kpis}>
          {report.tiles.map((t) => {
            const v = tileView(t);
            const note = v.parts.length ? v.parts.map((p, i) => <span key={i}>{i > 0 && " · "}{p}</span>) : undefined;
            const line = report.blocks.find((b) => b.type === "line" && b.key === SPARK_FOR[t.key]);
            const spark = line && line.type === "line" ? <Sparkline points={line.points} /> : undefined;
            return <Kpi key={t.key} label={TILE_LABEL[t.key]} value={v.value} note={note} tone={v.tone} spark={spark} />;
          })}
        </div>
      )}

      {verdictBlock && verdictBlock.type === "ad_verdict" && <AdVerdictCard block={verdictBlock} campaigns={campaignRows && campaignRows.type === "campaigns" ? campaignRows.rows : []} />}
      {scaleBlock && scaleBlock.type === "ad_scale" && scaleBlock.rows.length > 0 && <AdScaleCard block={scaleBlock} />}

      {top.length > 0 && (
        <section className={profit.stack}>
          <h2 className={styles.themeTitle}>Điểm chính</h2>
          <div className={styles.heroGrid}>
            {top.map((i) => {
              const x = insightText(i);
              return (
                <div key={i.id} className={`${styles.hero} ${i.tone === "good" ? styles.good : i.tone === "warn" ? styles.warn : ""}`}>
                  <span className={styles.heroTag}>{TONE[i.tone].label}</span>
                  <h3>{x.title}</h3>
                  <div className={styles.detail}>{x.detail.map((line, k) => <span key={k}>{line}{" "}</span>)}</div>
                  <div className={styles.tryIt}><b>Nên thử: </b>{x.tryIt}</div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {report.insights.length === 0 && report.notes.length === 0 && (
        <div className={profit.empty}><b style={{ color: "var(--text)" }}>Chưa thấy điều gì nổi bật</b><span>Số liệu của bạn đang ổn định, hoặc chưa đủ khác biệt để kết luận. Thêm dữ liệu mới rồi quay lại.</span></div>
      )}

      {TONE_GROUPS.map((g) => {
        const list = rest.filter((i) => i.tone === g.tone).sort((a, b) => THEME_ORDER.indexOf(a.theme) - THEME_ORDER.indexOf(b.theme) || b.score - a.score);
        if (list.length === 0) return null;
        return (
          <section key={g.tone} className={`${styles.group} ${styles[`group_${g.tone}`]}`}>
            <div className={styles.groupHead}>
              <span className={styles.gIcon} aria-hidden>{g.icon}</span>
              <div>
                <h2>{TONE[g.tone].label}</h2>
                <p>{g.desc}</p>
              </div>
              <span className={styles.gCount}>{`${list.length} nhận định`}</span>
            </div>
            <div className={styles.groupList}>
              {list.map((i) => <InsightCard key={i.id} insight={i} />)}
            </div>
          </section>
        );
      })}

      {(chartBlocks.length > 0 || derived.length > 0) && (
        <section className={profit.stack}>
          <h2 className={styles.themeTitle}>Biểu đồ</h2>
          <div className={styles.charts}>
            {chartBlocks.map((b) => (
              <div key={blockKey(b)}>
                <Card title={BLOCK_TITLE[blockKey(b)] ?? ""}>
                  <BlockView block={b} />
                </Card>
              </div>
            ))}
            {derived.map((c) => (
              <div key={c.id}>
                <Card title={c.title}>{c.node}</Card>
              </div>
            ))}
          </div>
        </section>
      )}

      {detailBlocks.length > 0 && (
        <section className={profit.stack}>
          <h2 className={styles.themeTitle}>Chi tiết số liệu</h2>
          <div className={styles.charts}>
            {detailBlocks.map((b) => (
              <div key={blockKey(b)} className={styles.wide}>
                <Card title={BLOCK_TITLE[blockKey(b)] ?? ""}>
                  <BlockView block={b} />
                </Card>
              </div>
            ))}
          </div>
        </section>
      )}

      <p className={styles.method}>{copy.method}</p>
    </div>
  );
}
