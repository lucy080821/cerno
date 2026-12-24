"use client";

import { useEffect, useState } from "react";
import { analyzeVideo } from "@/lib/publish/analyze-client";
import { ApiError, api, type AiPrefs } from "./api";

/** Có nên tự phân tích video khi tải lên không: công tắc đang bật VÀ có key (của người dùng hoặc key ElevenLabs dùng chung của Cerno) để AI nghe hoặc xem video (ElevenLabs/OpenAI nhận dạng giọng nói, Claude/OpenAI xem hình). */
export function useAnalysisSettings(): { auto: boolean; hasKey: boolean; language: AiPrefs["language"] } {
  const [s, setS] = useState<{ auto: boolean; hasKey: boolean; language: AiPrefs["language"] }>({ auto: false, hasKey: false, language: "vi" });
  useEffect(() => {
    let alive = true;
    Promise.all([api.aiPrefs(), api.aiKeys()])
      .then(([p, k]) => {
        if (alive) setS({ auto: p.prefs.autoAnalyze, language: p.prefs.language, hasKey: !!k.sharedStt || !!k.cernoAi || k.keys.some((x) => x.provider === "elevenlabs" || x.provider === "openai" || x.provider === "anthropic") });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return s;
}

/** Câu báo tiến độ khi AI nghe video; `total` chỉ có với video dài (nghe từng phần 10 phút). */
export const hearingLabel = (done = 0, total = 0): string => (total > 1 ? `AI đang nghe video dài: xong ${done}/${total} phần…` : "AI đang xem và nghe video…");

/** Chạy phân tích một video với ngôn ngữ đã cài. `busy` = câu tiến độ (null khi rảnh); `run` trả câu lỗi, xong thì null. */
export function useAnalyze() {
  const { language } = useAnalysisSettings();
  const [busy, setBusy] = useState<string | null>(null);
  async function run(videoId: string, source: Blob | (() => Promise<Blob>)): Promise<string | null> {
    setBusy(hearingLabel());
    try {
      await analyzeVideo(videoId, source, language, (d, n) => setBusy(hearingLabel(d, n)));
      return null;
    } catch (e) {
      return e instanceof ApiError ? e.message : "AI chưa đọc được video.";
    } finally {
      setBusy(null);
    }
  }
  return { busy, run };
}
