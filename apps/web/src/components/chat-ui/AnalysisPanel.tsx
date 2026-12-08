"use client";

import { CuIcon } from "./Icons";
import s from "./chat-ui.module.css";

interface Props {
  /** Các bước AI đã tra cứu trong lượt gần nhất. */
  steps: readonly string[];
  /** AI đang chạy (bước cuối còn đang làm). */
  busy: boolean;
  tone?: "dark" | "light";
}

/** Thẻ tiến trình: đang chạy = vòng xoay + tên bước + bộ đếm; xong = dấu tick "Phân tích hoàn tất" + n/n + "Xong". */
export function ProgressCard({ steps, busy, tone = "dark" }: Props) {
  if (steps.length === 0 && !busy) return null;
  const n = steps.length;
  const last = steps[n - 1];
  return (
    <div className={`${s.cu} ${s.progress}`} data-tone={tone} data-state={busy ? "run" : "done"} role="status" aria-live="polite">
      <span className={s.progressIcon}>{busy ? <span className={s.spin} aria-hidden /> : <CuIcon name="check" size={15} />}</span>
      <span className={s.progressText}>
        <div className={s.progressTitle}>{busy ? last || "AI đang tra cứu số liệu…" : "Phân tích hoàn tất"}</div>
        <div className={s.progressSub}>{busy ? "Đang tính" : "Xong"}</div>
      </span>
      <span className={s.progressCount}>{busy ? n : `${n}/${n}`}</span>
    </div>
  );
}

/** Bảng "Phân tích" bên phải màn rộng: danh sách các bước AI đã tra cứu kèm thẻ tiến trình ở đáy. */
export function AnalysisPanel({ steps, busy, tone = "dark" }: Props) {
  return (
    <div className={`${s.cu} ${s.panel}`} data-tone={tone}>
      <div className={s.panelHead}>Phân tích</div>
      {steps.length === 0 ? (
        <p className={s.panelEmpty}>Khi bạn đặt câu hỏi, các bước AI tra cứu số liệu sẽ hiện ở đây.</p>
      ) : (
        <ol className={s.steps}>
          {steps.map((t, i) => {
            const active = busy && i === steps.length - 1;
            return (
              <li key={i} className={s.step} data-state={active ? "active" : "done"}>
                <span className={s.stepDot}>{active ? <span className={s.spin} aria-hidden /> : <CuIcon name="check" size={11} />}</span>
                <span>{t}</span>
              </li>
            );
          })}
        </ol>
      )}
      <ProgressCard steps={steps} busy={busy} tone={tone} />
    </div>
  );
}
