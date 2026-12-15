"use client";

import { useEffect, useState } from "react";
import { api, type AiPrefs } from "./api";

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
