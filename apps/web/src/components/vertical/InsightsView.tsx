"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ErrorBox, Loading } from "@/components/profit/Shared";
import { Card, Kpi } from "@/components/profit/Shared";
import { dayText } from "@/components/profit/format";
import profit from "@/components/profit/profit.module.css";
import { useShell } from "@/lib/shell/store";
import { headlines, type Insight, type InsightReport } from "@/lib/verticals/insights";
import { BLOCK_TITLE, BlockView, blockKey } from "./InsightCharts";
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

function InsightCard({ insight }: { insight: Insight }) {
  const askAi = useShell((st) => st.askAi);
  const x = insightText(insight);
  const tone = TONE[insight.tone];
  return (
    <div className={styles.insight}>
      <div className={styles.insightHead}>
        <span className={`${profit.badge} ${tone.badge ? profit[tone.badge] : ""}`}>{tone.label}</span>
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
export function InsightsView() {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/vertical/insights?vertical=social", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) setError(json.error ?? "Không tải được phân tích.");
      else {
        setData(json as Payload);
        setError("");
      }
    } catch {
      setError("Lỗi mạng, thử lại sau.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!data && !error) return <Loading />;
  if (!data) return <ErrorBox message={error} retry={() => void load()} />;

  return <InsightsBody data={data} />;
}

/** Phần hiển thị (tách khỏi việc tải dữ liệu để kiểm thử và chụp giao diện bằng dữ liệu giả). */
export function InsightsBody({ data }: { data: Payload }) {
  const [active, setActive] = useState(0);
  if (data.reports.length === 0) {
    return (
      <div className={profit.empty}>
        <b style={{ color: "var(--text)", fontSize: "1.05rem" }}>Chưa có dữ liệu kênh để phân tích</b>
        <span>Kết nối kênh YouTube bằng link, hoặc tải số liệu theo ngày từ Facebook, TikTok, Instagram (cần các cột Ngày, Nền tảng, Tiếp cận, Tương tác). Cerno sẽ tự tìm xu hướng, nội dung hiệu quả và thời điểm đăng tốt.</span>
        <Link href="/sources" className={`${profit.btn} ${profit.primary}`}>Thêm dữ liệu kênh</Link>
      </div>
    );
  }

  const cur = data.reports[Math.min(active, data.reports.length - 1)]!;
  const { report } = cur;
  const top = headlines(report.insights, 3);
  const topIds = new Set(top.map((i) => i.id));
  const rest = report.insights.filter((i) => !topIds.has(i.id));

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
        {report.profile === "social" ? ` · Dữ liệu đến ngày ${dayText(report.asOf)}` : " · Tính đến hôm nay"}
      </div>

      {report.notes.map((n, i) => (
        <div key={i} className={profit.note}>{noteText(n)}</div>
      ))}

      {report.tiles.length > 0 && (
        <div className={profit.kpis}>
          {report.tiles.map((t) => {
            const v = tileView(t);
            const note = v.parts.length ? v.parts.map((p, i) => <span key={i}>{i > 0 && " · "}{p}</span>) : undefined;
            return <Kpi key={t.key} label={TILE_LABEL[t.key]} value={v.value} note={note} tone={v.tone} />;
          })}
        </div>
      )}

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

      {THEME_ORDER.map((theme) => {
        const list = rest.filter((i) => i.theme === theme);
        if (list.length === 0) return null;
        return (
          <section key={theme} className={styles.theme}>
            <h2 className={styles.themeTitle}>{THEME_TITLE[theme]}</h2>
            {list.map((i) => <InsightCard key={i.id} insight={i} />)}
          </section>
        );
      })}

      {report.blocks.length > 0 && (
        <div className={styles.charts}>
          {report.blocks.map((b) => (
            <div key={blockKey(b)} className={b.type === "videos" || b.type === "platforms" ? styles.wide : undefined}>
              <Card title={BLOCK_TITLE[blockKey(b)] ?? ""}>
                <BlockView block={b} />
              </Card>
            </div>
          ))}
        </div>
      )}

      <p className={styles.method}>
        Cách tính: so sánh trung vị (không bị lệch bởi vài video trúng), chỉ dùng video đã đăng từ 3 tuần trở lên và chỉ nêu nhận định khi mỗi nhóm có đủ mẫu. Đây là mối liên hệ trong dữ liệu của bạn, chưa chắc là nguyên nhân: hãy thử rồi đo lại. Số liệu cập nhật khi bạn tải dữ liệu mới.
      </p>
    </div>
  );
}
