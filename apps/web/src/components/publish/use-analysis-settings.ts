"use client";

import { useEffect, useState } from "react";
import { api, type AiPrefs } from "./api";

/** Có nên tự phân tích video khi tải lên không: công tắc đang bật VÀ đã gắn key nhận dạng giọng nói (ElevenLabs hoặc OpenAI). */
export function useAnalysisSettings(): { auto: boolean; hasKey: boolean; language: AiPrefs["language"] } {
  const [s, setS] = useState<{ auto: boolean; hasKey: boolean; language: AiPrefs["language"] }>({ auto: false, hasKey: false, language: "auto" });
  useEffect(() => {
    let alive = true;
    Promise.all([api.aiPrefs(), api.aiKeys()])
      .then(([p, k]) => {
        if (alive) setS({ auto: p.prefs.autoAnalyze, language: p.prefs.language, hasKey: k.keys.some((x) => x.provider === "elevenlabs" || x.provider === "openai") });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return s;
}
