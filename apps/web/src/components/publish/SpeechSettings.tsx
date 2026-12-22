"use client";

import { useEffect, useState } from "react";
import { useDialog } from "@/components/ui/DialogProvider";
import { MAX_GLOSSARY_CHARS } from "@/lib/publish/transcript";
import { ApiError, api, type AiPrefs } from "./api";
import s from "./publish.module.css";

/**
 * Nhận dạng giọng nói để AI "đọc" video: key ElevenLabs (Scribe) của người dùng, hoặc dùng lại key OpenAI (whisper-1) nếu không có.
 * Có key ElevenLabs dùng chung của Cerno (`shared`) thì không cần gắn key: ẩn ô nhập (người đã lưu key riêng vẫn thấy để xoá).
 * Kèm công tắc tự phân tích khi tải video lên và ngôn ngữ lời thoại. Chỉ phần âm thanh được gửi đi, không phải video.
 */
export function SpeechSettings({ eleven, hasOpenAi, shared = false, onChanged }: { eleven: { key_hint: string | null } | null; hasOpenAi: boolean; shared?: boolean; onChanged: () => Promise<void> }) {
  const dialog = useDialog();
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState<"test" | "save" | "prefs" | null>(null);
  const [msg, setMsg] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const [prefs, setPrefs] = useState<AiPrefs>({ autoAnalyze: false, language: "vi", glossary: "" });
  const [termInput, setTermInput] = useState("");
  const terms = prefs.glossary.split("\n").filter(Boolean);
  const [prefsMissing, setPrefsMissing] = useState(false);

  useEffect(() => {
    api
      .aiPrefs()
      .then((r) => {
        setPrefs(r.prefs);
        setPrefsMissing(!!r.migrationNeeded);
      })
      .catch(() => undefined);
  }, []);

  async function submit(testOnly: boolean) {
    setBusy(testOnly ? "test" : "save");
    setMsg(null);
    try {
      await api.saveAiKey({ provider: "elevenlabs", model: "scribe_v1", apiKey: apiKey.trim() || undefined, testOnly });
      setMsg({ text: testOnly ? "Key ElevenLabs dùng được." : "Đã lưu key ElevenLabs.", tone: "ok" });
      if (!testOnly) {
        setApiKey("");
        await onChanged();
      }
    } catch (e) {
      setMsg({ text: e instanceof ApiError ? e.message : "Không kết nối được.", tone: "err" });
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    const ok = await dialog.confirm({ title: "Xoá key ElevenLabs?", message: "Cerno sẽ xoá key đã lưu. Bạn có thể gắn lại bất cứ lúc nào.", confirmText: "Xoá key", tone: "danger" });
    if (!ok) return;
    await api.deleteAiKey("elevenlabs").catch(() => undefined);
    await onChanged();
  }

  async function saveTerms(list: string[]) {
    const glossary = list.join("\n");
    if (glossary.length <= MAX_GLOSSARY_CHARS) await savePrefs({ ...prefs, glossary });
  }

  async function savePrefs(next: AiPrefs) {
    const before = prefs;
    setPrefs(next);
    setBusy("prefs");
    setMsg(null);
    try {
      await api.saveAiPrefs(next);
    } catch (e) {
      setPrefs(before);
      setMsg({ text: e instanceof ApiError ? e.message : "Không lưu được cài đặt.", tone: "err" });
    } finally {
      setBusy(null);
    }
  }

  const ready = !!eleven || shared || hasOpenAi;
  const showKey = !!eleven || !shared;
  return (
    <div className={s.panel} style={{ marginTop: 16 }}>
      <div className={s.panelTitle}>Nhận dạng giọng nói: AI đọc nội dung video</div>
      <p className={`${s.muted} ${s.small}`} style={{ marginBottom: 12 }}>
        {shared && !eleven
          ? "Cerno tách phần tiếng ngay trên trình duyệt của bạn và chỉ gửi phần tiếng đó (không gửi video) tới ElevenLabs để lấy lời thoại."
          : "Cerno tách phần tiếng ngay trên trình duyệt của bạn và chỉ gửi phần tiếng đó (không gửi video) tới ElevenLabs bằng key của bạn để lấy lời thoại."}
        {" "}AI dùng lời thoại để viết mô tả, caption và tiêu đề có hook. Âm thanh không được lưu lại.
        {shared && !eleven ? "" : " ElevenLabs tính phí theo số phút tiếng."}
      </p>
      <div className={s.form} style={{ maxWidth: 560 }}>
        {shared && !eleven && <div className={`${s.notice} ${s.ok}`}>Cerno đã có sẵn key ElevenLabs dùng chung: bạn không cần gắn key, cứ bấm phân tích video là dùng được.</div>}
        {showKey && (
          <>
          <div className={s.field}>
            <label className={s.label} htmlFor="el-key">API key ElevenLabs</label>
            <input
              id="el-key"
              className={s.input}
              type="password"
              autoComplete="off"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={eleven?.key_hint ? `Đã lưu: ••••${eleven.key_hint} (bỏ trống để giữ)` : "Dán API key (cần quyền Speech to Text)"}
            />
          </div>
          {!eleven && hasOpenAi && <div className={`${s.notice} ${s.info}`}>Chưa có key ElevenLabs: Cerno sẽ dùng key OpenAI (whisper-1) đã gắn ở trên để nhận dạng giọng nói.</div>}
          <div className={s.row}>
            <button className={s.btn} disabled={!!busy || (!apiKey.trim() && !eleven)} onClick={() => submit(true)}>{busy === "test" ? "Đang thử…" : "Thử kết nối"}</button>
            <button className={`${s.btn} ${s.primary}`} disabled={!!busy || !apiKey.trim()} onClick={() => submit(false)}>{busy === "save" ? "Đang lưu…" : "Lưu"}</button>
            {eleven && <button className={`${s.link} ${s.danger}`} onClick={remove}>Xoá key này</button>}
          </div>
          </>
        )}
        {msg && <div className={`${s.notice} ${msg.tone === "ok" ? s.ok : s.err}`} role="status">{msg.text}</div>}

        <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "4px 0" }} />

        <label className={s.switch}>
          <input type="checkbox" checked={prefs.autoAnalyze} disabled={!ready || busy === "prefs" || prefsMissing} onChange={(e) => savePrefs({ ...prefs, autoAnalyze: e.target.checked })} />
          <span className={s.track} aria-hidden />
          <span>Tự phân tích video khi tải lên</span>
        </label>
        <span className={`${s.small} ${s.muted}`}>
          {ready ? "Mỗi video tải lên sẽ được nhận dạng giọng nói và AI soạn sẵn caption để bạn chỉnh. Tốn phí theo số phút tiếng, bạn vẫn có thể bấm phân tích tay từng video." : "Gắn key ElevenLabs (hoặc OpenAI) trước để bật."}
        </span>
        {prefsMissing && <div className={`${s.notice} ${s.warn}`}>Cần chạy migration 0037_video_ai.sql trên Supabase để lưu cài đặt này.</div>}
        <div className={s.field}>
          <label className={s.label} htmlFor="el-lang">Ngôn ngữ lời thoại</label>
          <select id="el-lang" className={s.select} value={prefs.language} disabled={busy === "prefs" || prefsMissing} onChange={(e) => savePrefs({ ...prefs, language: e.target.value as AiPrefs["language"] })}>
            <option value="auto">Tự nhận diện (hay sai với tiếng Việt)</option>
            <option value="vi">Tiếng Việt</option>
            <option value="en">Tiếng Anh</option>
          </select>
        </div>
        <div className={s.field}>
          <label className={s.label} htmlFor="el-glossary">Từ điển thuật ngữ</label>
          <div className={s.termChips}>
            {terms.map((t) => (
              <span key={t} className={s.termChip} data-i18n-skip>
                {t.replace("=>", "→")}
                <button type="button" aria-label="Xoá" disabled={busy === "prefs" || prefsMissing} onClick={() => saveTerms(terms.filter((x) => x !== t))}>×</button>
              </span>
            ))}
          </div>
          <input
            id="el-glossary"
            className={s.input}
            maxLength={120}
            value={termInput}
            disabled={busy === "prefs" || prefsMissing}
            placeholder="Gõ thuật ngữ rồi nhấn Enter, ví dụ Kubernetes"
            onChange={(e) => setTermInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              const v = termInput.trim();
              if (v && !terms.includes(v)) void saveTerms([...terms, v]);
              setTermInput("");
            }}
          />
          <span className={`${s.small} ${s.muted}`}>{"Chữ nhận dạng sai chính tả gần giống sẽ được sửa tự động. Nếu máy nghe ra chữ rất khác, gõ dạng 'chữ sai => chữ đúng' (ví dụ cu bơ nét => Kubernetes). AI cũng sẽ gợi ý ở màn chi tiết video, bạn chỉ cần bấm đồng ý. Áp dụng cho video phân tích từ giờ."}</span>
        </div>
      </div>
    </div>
  );
}
