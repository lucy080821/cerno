"use client";

import { useCallback, useEffect, useState } from "react";
import { useDialog } from "@/components/ui/DialogProvider";
import { Spinner } from "@/components/Spinner";
import { modelsFor } from "@/lib/publish/ai-models";
import { ApiError, api } from "./api";
import { SpeechSettings } from "./SpeechSettings";
import s from "./publish.module.css";

type Provider = "anthropic" | "openai" | "openai_compatible";
const LABEL: Record<Provider, string> = {
  anthropic: "Claude (Anthropic)",
  openai: "OpenAI",
  openai_compatible: "Máy chủ AI kiểu OpenAI (Ollama, vLLM, LM Studio, Qwen…)",
};

/**
 * Gắn API key AI của người dùng để viết caption. Key được mã hoá trên máy chủ, giao diện chỉ thấy 4 ký tự cuối. Máy chủ tự host phải mở ra
 * Internet qua địa chỉ https:// (vd tunnel), không nhận địa chỉ nội bộ.
 */
export function AiSettings() {
  const dialog = useDialog();
  const [keys, setKeys] = useState<{ provider: string; base_url: string | null; model: string; key_hint: string | null }[] | null>(null);
  const [defaults, setDefaults] = useState<Record<string, string>>({});
  const [sharedStt, setSharedStt] = useState(false);
  const [cernoAi, setCernoAi] = useState(false);
  const [provider, setProvider] = useState<Provider>("anthropic");
  const [model, setModel] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState<"test" | "save" | null>(null);
  const [msg, setMsg] = useState<{ text: string; tone: "ok" | "err" } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api.aiKeys();
      setKeys(r.keys);
      setDefaults(r.defaults);
      setSharedStt(!!r.sharedStt);
      setCernoAi(!!r.cernoAi);
      const cur = r.keys.find((k) => k.provider !== "elevenlabs");
      if (cur) {
        setProvider(cur.provider as Provider);
        setModel(cur.model);
        setBaseUrl(cur.base_url ?? "");
      } else setModel(r.defaults.anthropic ?? "");
    } catch (e) {
      setKeys([]);
      setMsg({ text: e instanceof ApiError ? e.message : "Không tải được cài đặt.", tone: "err" });
    }
  }, []);
  useEffect(() => void load(), [load]);

  const saved = keys?.find((k) => k.provider === provider);
  const models = modelsFor(provider);

  async function submit(testOnly: boolean) {
    setBusy(testOnly ? "test" : "save");
    setMsg(null);
    try {
      await api.saveAiKey({ provider, model: model.trim(), baseUrl: provider === "openai_compatible" ? baseUrl : undefined, apiKey: apiKey.trim() || undefined, testOnly });
      setMsg({ text: testOnly ? "Kết nối được với AI." : "Đã lưu. Nút \"AI viết caption\" sẽ dùng cài đặt này.", tone: "ok" });
      if (!testOnly) {
        setApiKey("");
        await load();
      }
    } catch (e) {
      setMsg({ text: e instanceof ApiError ? e.message : "Không kết nối được.", tone: "err" });
    } finally {
      setBusy(null);
    }
  }

  async function remove(p: string) {
    const ok = await dialog.confirm({ title: "Xoá API key?", message: "Cerno sẽ xoá key đã lưu. Bạn có thể gắn lại bất cứ lúc nào.", confirmText: "Xoá key", tone: "danger" });
    if (!ok) return;
    await api.deleteAiKey(p).catch(() => undefined);
    await load();
  }

  if (keys === null) return <Spinner />;
  return (
    <>
    <div className={s.panel}>
      <div className={s.panelTitle}>AI viết caption bằng API key của bạn</div>
      <p className={`${s.muted} ${s.small}`} style={{ marginBottom: 12 }}>
        Cerno gửi tên video, mô tả bạn nhập, lời thoại đã nhận dạng và hồ sơ thương hiệu cho nhà cung cấp AI bạn chọn, khi AI viết caption. Chi phí tính vào tài khoản AI của bạn. Key được mã hoá và không bao giờ hiện lại đầy đủ.
      </p>
      <div className={s.form} style={{ maxWidth: 560 }}>
        <div className={s.field}>
          <label className={s.label} htmlFor="ai-provider">Nhà cung cấp</label>
          <select
            id="ai-provider"
            className={s.select}
            value={provider}
            onChange={(e) => {
              const p = e.target.value as Provider;
              setProvider(p);
              const k = keys.find((x) => x.provider === p);
              setModel(k?.model ?? defaults[p] ?? "");
              setBaseUrl(k?.base_url ?? "");
              setApiKey("");
            }}
          >
            {(Object.keys(LABEL) as Provider[]).map((p) => (
              <option key={p} value={p}>{LABEL[p]}</option>
            ))}
          </select>
        </div>
        {cernoAi && !keys.some((k) => k.provider !== "elevenlabs") && (
          <div className={`${s.notice} ${s.ok}`} role="status">Gói Trả phí đã có AI của Cerno: bạn không cần gắn key. Gắn key riêng chỉ khi muốn dùng model khác.</div>
        )}
        {provider === "openai_compatible" && (
          <div className={s.field}>
            <label className={s.label} htmlFor="ai-base">Địa chỉ API (https://…/v1)</label>
            <input id="ai-base" className={s.input} value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://ai.tenmien.com/v1" />
            <span className={`${s.small} ${s.muted}`}>Máy tự host cần mở ra Internet qua tên miền có HTTPS (ví dụ Cloudflare Tunnel). Không nhận địa chỉ http:// hay mạng nội bộ.</span>
          </div>
        )}
        <div className={s.field}>
          <label className={s.label} htmlFor="ai-model">Model</label>
          {models ? (
            <select id="ai-model" className={s.select} value={model} onChange={(e) => setModel(e.target.value)}>
              {!models.some((m) => m.id === model) && <option value={model}>{model} (đang dùng)</option>}
              <optgroup label="Mới nhất">
                {models.filter((m) => m.group === "latest").map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </optgroup>
              <optgroup label="Đời cũ">
                {models.filter((m) => m.group === "older").map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </optgroup>
            </select>
          ) : (
            <input id="ai-model" className={s.input} value={model} onChange={(e) => setModel(e.target.value)} />
          )}
        </div>
        <div className={s.field}>
          <label className={s.label} htmlFor="ai-key">API key</label>
          <input id="ai-key" className={s.input} type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={saved?.key_hint ? `Đã lưu: ••••${saved.key_hint} (bỏ trống để giữ)` : "Dán API key"} />
        </div>
        {msg && <div className={`${s.notice} ${msg.tone === "ok" ? s.ok : s.err}`} role="status">{msg.text}</div>}
        <div className={s.row}>
          <button className={s.btn} disabled={!!busy || !model.trim()} onClick={() => submit(true)}>{busy === "test" ? "Đang thử…" : "Thử kết nối"}</button>
          <button className={`${s.btn} ${s.primary}`} disabled={!!busy || !model.trim() || (!apiKey.trim() && !saved)} onClick={() => submit(false)}>{busy === "save" ? "Đang lưu…" : "Lưu"}</button>
          {saved && <button className={`${s.link} ${s.danger}`} onClick={() => remove(provider)}>Xoá key này</button>}
        </div>
      </div>
    </div>
    <SpeechSettings eleven={keys.find((k) => k.provider === "elevenlabs") ?? null} hasOpenAi={keys.some((k) => k.provider === "openai")} shared={sharedStt} onChanged={load} />
    </>
  );
}