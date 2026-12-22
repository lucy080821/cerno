"use client";

import { useState } from "react";
import { useDialog } from "@/components/ui/DialogProvider";
import { BRAND_MAX, parseBrand, type BrandLang, type BrandProfile } from "@/lib/publish/media-settings";
import type { SettingsData } from "./SettingsView";
import { useSave } from "./use-save";
import p from "@/components/publish/publish.module.css";
import s from "./settings.module.css";

const LANGS: { id: BrandLang; label: string }[] = [
  { id: "video", label: "Theo lời thoại của video" },
  { id: "vi", label: "Luôn tiếng Việt" },
  { id: "en", label: "Luôn tiếng Anh" },
];

/** Hồ sơ thương hiệu cho AI viết caption: một bản chung, mỗi kênh ghi đè được từng ô. */
export function BrandSection(data: SettingsData) {
  const { settings, channels } = data;
  const dialog = useDialog();
  const [channel, setChannel] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  async function pick(id: string | null) {
    if (id === channel) return;
    if (dirty && !(await dialog.confirm({ title: "Bỏ thay đổi chưa lưu?", message: "Hồ sơ đang sửa chưa được lưu.", confirmText: "Bỏ thay đổi", tone: "danger" }))) return;
    setDirty(false);
    setChannel(id);
  }
  return (
    <section className={p.panel}>
      <div className={p.panelTitle}>Hồ sơ thương hiệu</div>
      <p className={s.lead}>AI đọc hồ sơ này mỗi khi viết caption để đúng giọng của bạn. Hồ sơ được gửi cho nhà cung cấp AI đang dùng.</p>
      {channels.length > 0 && (
        <div className={s.tabs} role="group" aria-label="Chọn hồ sơ">
          <button type="button" className={p.chip} aria-pressed={channel === null} onClick={() => void pick(null)}>Dùng chung</button>
          {channels.map((c) => (
            <button key={c.id} type="button" className={p.chip} aria-pressed={channel === c.id} onClick={() => void pick(c.id)} data-i18n-skip>{c.name}</button>
          ))}
        </div>
      )}
      {channel && <div className={`${p.notice} ${p.info}`}>Ô nào để trống thì kênh này dùng theo hồ sơ dùng chung.</div>}
      <BrandForm key={channel ?? "shared"} {...data} channelId={channel} initial={channel ? settings.channels[channel] ?? parseBrand({}) : settings.brand} onDirty={setDirty} />
    </section>
  );
}

function BrandForm({ settings, onSaved, channelId, initial, onDirty }: SettingsData & { channelId: string | null; initial: BrandProfile; onDirty: (d: boolean) => void }) {
  const { busy, msg, setMsg, save } = useSave(onSaved);
  const [v, setV] = useState(initial);
  const [tags, setTags] = useState(initial.hashtags.map((h) => `#${h}`).join(" "));
  const shared = channelId ? settings.brand : null;
  const touch = () => { onDirty(true); setMsg(null); };
  const set = (patch: Partial<BrandProfile>) => { setV((x) => ({ ...x, ...patch })); touch(); };
  const hint = (value: string, example: string) => ({ placeholder: value || example, ...(value ? { "data-i18n-skip": true } : {}) });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const brand = parseBrand({ ...v, hashtags: tags.split(/[\s,]+/) });
    if (await save({ brand, ...(channelId ? { channelId } : {}) })) {
      setV(brand);
      setTags(brand.hashtags.map((h) => `#${h}`).join(" "));
      onDirty(false);
    }
  }

  return (
    <form className={s.form} onSubmit={submit}>
      <label className={p.field}>
        <span className={p.label}>Giới thiệu thương hiệu</span>
        <textarea className={p.textarea} rows={3} maxLength={BRAND_MAX.about} value={v.about} onChange={(e) => set({ about: e.target.value })} {...hint(shared?.about ?? "", "Bạn làm gì, cho ai, điều gì khiến bạn khác biệt")} />
      </label>
      <div className={p.two}>
        <label className={p.field}>
          <span className={p.label}>Giọng văn mặc định</span>
          <input className={p.input} maxLength={BRAND_MAX.tone} value={v.tone} onChange={(e) => set({ tone: e.target.value })} {...hint(shared?.tone ?? "", "Ví dụ: gần gũi, hài hước, không sáo rỗng")} />
        </label>
        <label className={p.field}>
          <span className={p.label}>Ngôn ngữ caption</span>
          <select className={p.select} value={v.lang} onChange={(e) => set({ lang: e.target.value as BrandLang })}>
            {shared && <option value="">Theo hồ sơ dùng chung</option>}
            {LANGS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
        </label>
        <label className={p.field}>
          <span className={p.label}>Từ nên dùng</span>
          <input className={p.input} maxLength={BRAND_MAX.use} value={v.use} onChange={(e) => set({ use: e.target.value })} {...hint(shared?.use ?? "", "Cách nhau bằng dấu phẩy")} />
        </label>
        <label className={p.field}>
          <span className={p.label}>Từ cần tránh</span>
          <input className={p.input} maxLength={BRAND_MAX.avoid} value={v.avoid} onChange={(e) => set({ avoid: e.target.value })} {...hint(shared?.avoid ?? "", "Cách nhau bằng dấu phẩy")} />
        </label>
        <label className={p.field}>
          <span className={p.label}>Kêu gọi hành động, liên hệ</span>
          <input className={p.input} maxLength={BRAND_MAX.cta} value={v.cta} onChange={(e) => set({ cta: e.target.value })} {...hint(shared?.cta ?? "", "Ví dụ: Nhắn tin để được tư vấn, 0900 000 000")} />
        </label>
        <label className={p.field}>
          <span className={p.label}>Hashtag cố định (tối đa 10)</span>
          <input className={p.input} maxLength={700} value={tags} onChange={(e) => { setTags(e.target.value); touch(); }} {...hint(shared?.hashtags.map((h) => `#${h}`).join(" ") ?? "", "#thuonghieu #sanpham")} />
        </label>
      </div>
      <fieldset className={s.samples}>
        <legend className={p.label}>Caption mẫu bạn ưng ý</legend>
        <span className={`${p.small} ${p.muted}`}>Dán 2–3 caption đã viết tốt để AI học cách viết. AI không chép lại nội dung.</span>
        {Array.from({ length: BRAND_MAX.samples }, (_, i) => (
          <textarea key={i} className={p.textarea} rows={2} maxLength={BRAND_MAX.sample} value={v.samples[i] ?? ""} aria-label={`Caption mẫu ${i + 1}`} onChange={(e) => set({ samples: Array.from({ length: BRAND_MAX.samples }, (_x, j) => (j === i ? e.target.value : v.samples[j] ?? "")) })} {...hint(shared?.samples[i] ?? "", `Caption mẫu ${i + 1}`)} />
        ))}
      </fieldset>
      {msg && <div className={`${p.notice} ${msg.tone === "ok" ? p.ok : p.err}`} role="status">{msg.text}</div>}
      <div className={p.row}><button className={`${p.btn} ${p.primary}`} disabled={busy}>{busy ? "Đang lưu…" : "Lưu hồ sơ"}</button></div>
    </form>
  );
}
