import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildSegments, plainText, STT_SAMPLE_RATE, type Transcript, type TWord } from "@/lib/publish/transcript";
import { encodeWav } from "@/lib/publish/wav";
import { decrypt } from "@/lib/server/crypto";
import { ensureRuntimeConfig } from "@/lib/server/runtime-config";

/**
 * Nhận dạng giọng nói (speech-to-text) bằng API key CỦA NGƯỜI DÙNG: ElevenLabs Scribe (ưu tiên nếu có key) hoặc OpenAI whisper-1
 * (dùng lại key OpenAI đã gắn để viết caption). Máy chủ chỉ chuyển tiếp âm thanh, KHÔNG lưu âm thanh. Cả hai cho mốc thời gian
 * từng từ để làm phụ đề.
 */
export type SttProvider = "elevenlabs" | "openai";
export interface SttKey {
  provider: SttProvider;
  model: string;
  apiKey: string;
  /** Key dùng chung của Cerno (tính vào hạn mức phút của gói). */
  shared?: boolean;
}

export const ELEVENLABS_STT_MODEL = "scribe_v1";
export const OPENAI_STT_MODEL = "whisper-1";
export type SttLanguage = "auto" | "vi" | "en";

export class SttError extends Error {
  /** `upstream` = mã HTTP của nhà cung cấp (nếu có), để phân biệt "key sai" với "âm thanh bị từ chối". */
  constructor(message: string, readonly status = 502, readonly upstream?: number) {
    super(message);
  }
}

const TIMEOUT = 150_000;
const MAX_RESPONSE = 5_000_000;

/**
 * Key ElevenLabs DÙNG CHUNG cho mọi tài khoản (chủ Cerno trả phí): `ELEVENLABS_API_KEY` (app_config hoặc biến môi trường),
 * không có thì dùng key ElevenLabs đã lưu của tài khoản `ELEVENLABS_SHARED_USER_ID` (đổi key ở Cài đặt AI của tài khoản đó là đổi cho mọi người).
 * null = chưa cấu hình.
 */
export async function loadSharedSttKey(admin: SupabaseClient): Promise<SttKey | null> {
  await ensureRuntimeConfig();
  const direct = process.env.ELEVENLABS_API_KEY?.trim();
  if (direct) return { provider: "elevenlabs", model: ELEVENLABS_STT_MODEL, apiKey: direct };
  const owner = process.env.ELEVENLABS_SHARED_USER_ID?.trim();
  if (!owner || !/^[0-9a-f-]{36}$/i.test(owner)) return null;
  const { data } = await admin.from("ai_user_keys").select("key_enc").eq("user_id", owner).eq("provider", "elevenlabs").maybeSingle();
  if (!data) return null;
  try {
    return { provider: "elevenlabs", model: ELEVENLABS_STT_MODEL, apiKey: decrypt((data as { key_enc: string }).key_enc) };
  } catch {
    return null;
  }
}

/** Key nhận dạng giọng nói: ElevenLabs riêng của người dùng → key ElevenLabs dùng chung → key OpenAI của người dùng. null = chưa có. */
export async function loadSttKey(admin: SupabaseClient, userId: string): Promise<SttKey | null> {
  const { data } = await admin.from("ai_user_keys").select("provider, key_enc").eq("user_id", userId).in("provider", ["elevenlabs", "openai"]);
  const rows = (data ?? []) as { provider: SttProvider; key_enc: string }[];
  const own = (p: SttProvider): SttKey | null => {
    const row = rows.find((r) => r.provider === p);
    if (!row) return null;
    try {
      return { provider: p, model: p === "elevenlabs" ? ELEVENLABS_STT_MODEL : OPENAI_STT_MODEL, apiKey: decrypt(row.key_enc) };
    } catch {
      return null;
    }
  };
  const mine = own("elevenlabs");
  if (mine) return mine;
  const shared = await loadSharedSttKey(admin);
  return shared ? { ...shared, shared: true } : own("openai");
}

const LANG3: Record<string, string> = { vie: "vi", eng: "en" };
const normLang = (l: unknown): string => {
  const s = typeof l === "string" ? l.toLowerCase() : "";
  return LANG3[s] ?? s ?? "";
};
const num = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) ? Math.max(0, x) : 0);

/** Lời thoại hoàn chỉnh từ các từ có mốc giờ. */
export function finish(provider: SttProvider, model: string, language: string, words: TWord[], text: string): Transcript {
  const t: Transcript = { v: 1, provider, model, language, text: text.trim(), segments: buildSegments(words), words };
  t.text = plainText({ text: t.text, segments: t.segments }) || words.map((w) => w.t).join(" ");
  return t;
}

/** ElevenLabs trả `words` gồm cả "spacing" và "audio_event" (tiếng cười, nhạc...): chỉ giữ từ thật. */
export function parseElevenLabs(json: unknown): Transcript {
  const j = (json ?? {}) as { language_code?: string; text?: string; words?: { text?: string; start?: number; end?: number; type?: string }[] };
  const words: TWord[] = (j.words ?? [])
    .filter((w) => w.type === "word" && typeof w.text === "string" && w.text.trim())
    .map((w) => ({ s: num(w.start), e: num(w.end), t: (w.text as string).trim() }));
  return finish("elevenlabs", ELEVENLABS_STT_MODEL, normLang(j.language_code), words, typeof j.text === "string" ? j.text : "");
}

export function parseOpenAi(json: unknown): Transcript {
  const j = (json ?? {}) as { language?: string; text?: string; words?: { word?: string; start?: number; end?: number }[] };
  const words: TWord[] = (j.words ?? [])
    .filter((w) => typeof w.word === "string" && w.word.trim())
    .map((w) => ({ s: num(w.start), e: num(w.end), t: (w.word as string).trim() }));
  return finish("openai", OPENAI_STT_MODEL, normLang(j.language), words, typeof j.text === "string" ? j.text : "");
}

function mapStatus(provider: SttProvider, status: number): SttError {
  const name = provider === "elevenlabs" ? "ElevenLabs" : "OpenAI";
  if (status === 401 || status === 403)
    return new SttError(provider === "elevenlabs" ? "API key ElevenLabs không hợp lệ hoặc thiếu quyền Speech to Text." : "API key OpenAI không hợp lệ.", 400, status);
  if (status === 429) return new SttError(`${name} báo vượt giới hạn hoặc hết hạn mức của key, thử lại sau.`, 429, status);
  if (status === 413) return new SttError("File âm thanh quá lớn.", 400, status);
  if (status === 402) return new SttError(`Key ${name} đã hết hạn mức hoặc cần nâng gói.`, 402, status);
  return new SttError(`${name} báo lỗi khi nhận dạng giọng nói, thử lại sau.`, 502, status);
}

/** Gửi âm thanh (WAV, hoặc MP3 với từng khúc của video dài) đi nhận dạng. `f` thay được để test. */
export async function transcribe(key: SttKey, wav: Blob, language: SttLanguage, deps: { f?: typeof fetch } = {}): Promise<Transcript> {
  const f = deps.f ?? fetch;
  const form = new FormData();
  form.append("file", wav, wav.type === "audio/mpeg" ? "audio.mp3" : "audio.wav");
  let url: string;
  const headers: Record<string, string> = {};
  if (key.provider === "elevenlabs") {
    url = "https://api.elevenlabs.io/v1/speech-to-text";
    headers["xi-api-key"] = key.apiKey;
    form.append("model_id", key.model);
    form.append("timestamps_granularity", "word");
    form.append("tag_audio_events", "false");
    form.append("diarize", "false");
    if (language !== "auto") form.append("language_code", language);
  } else {
    url = "https://api.openai.com/v1/audio/transcriptions";
    headers.authorization = `Bearer ${key.apiKey}`;
    form.append("model", key.model);
    form.append("response_format", "verbose_json");
    form.append("timestamp_granularities[]", "word");
    form.append("timestamp_granularities[]", "segment");
    if (language !== "auto") form.append("language", language);
  }
  let res: Response;
  try {
    res = await f(url, { method: "POST", headers, body: form, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT) });
  } catch {
    throw new SttError("Không kết nối được tới dịch vụ nhận dạng giọng nói.");
  }
  if (!res.ok) throw mapStatus(key.provider, res.status);
  const text = await res.text().catch(() => "");
  if (text.length > MAX_RESPONSE) throw new SttError("Kết quả nhận dạng quá lớn.");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new SttError("Dịch vụ nhận dạng giọng nói trả kết quả không đúng chuẩn.");
  }
  return key.provider === "elevenlabs" ? parseElevenLabs(json) : parseOpenAi(json);
}

/** Thử key bằng một đoạn im lặng 1 giây. Nhà cung cấp chê âm thanh trống (400/404/415/422) vẫn coi là key dùng được. */
export async function testSttKey(key: SttKey, deps: { f?: typeof fetch } = {}): Promise<void> {
  const wav = encodeWav(new Float32Array(STT_SAMPLE_RATE), STT_SAMPLE_RATE);
  try {
    await transcribe(key, new Blob([wav as BlobPart], { type: "audio/wav" }), "auto", deps);
  } catch (e) {
    if (e instanceof SttError && e.upstream !== undefined && [400, 404, 415, 422].includes(e.upstream)) return;
    throw e;
  }
}
