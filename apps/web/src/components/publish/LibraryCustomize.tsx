"use client";

import { useState } from "react";
import { useDialog } from "@/components/ui/DialogProvider";
import { sortVideos } from "@/lib/publish/library";
import { LIBRARY_LAYOUTS, type LibraryLayout, type LibraryPrefs } from "@/lib/publish/library-prefs";
import type { VideoItem } from "@/lib/publish/types";
import s from "./library-customize.module.css";

const LAYOUTS: Record<LibraryLayout, { name: string; hint: string }> = {
  grid: { name: "Lưới thẻ", hint: "Mặc định, thẻ ngang đủ thông tin" },
  grid3: { name: "Lưới thoáng", hint: "3 cột, thẻ lớn" },
  grid5: { name: "Lưới dày", hint: "5 cột, nhiều video mỗi trang" },
  masonry: { name: "Gallery so le", hint: "Giữ tỉ lệ gốc, không viền" },
  mosaic: { name: "Gallery khảm", hint: "Ô lớn nhỏ xen kẽ" },
  list: { name: "Danh sách gọn", hint: "Một dòng một video" },
};

/** Hình minh hoạ nhỏ cho từng kiểu: các khối xám sắp theo đúng bố cục. */
function Preview({ k }: { k: LibraryLayout }) {
  const n = { grid: 8, grid3: 6, grid5: 10, masonry: 8, mosaic: 7, list: 4 }[k];
  return (
    <span className={s.pv} data-k={k} aria-hidden>
      {Array.from({ length: n }, (_, i) => <i key={i} />)}
    </span>
  );
}

/** Hộp thoại Tùy chỉnh thư viện: kiểu bố cục, bật/tắt khối trên cùng, chọn 2 video cho hai ô ngang trên cùng. */
export function LibraryCustomize({ prefs, videos, onSave, onClose }: { prefs: LibraryPrefs; videos: VideoItem[]; onSave: (p: LibraryPrefs) => Promise<string | null>; onClose: () => void }) {
  const dialog = useDialog();
  const [draft, setDraft] = useState(prefs);
  const [busy, setBusy] = useState(false);
  /** Ô đang chọn video (0 trái, 1 phải) hoặc null khi không mở bảng chọn. */
  const [picking, setPicking] = useState<number | null>(null);
  const options = sortVideos(videos.filter((v) => v.kind !== "image" && v.status === "ready"), "new");
  const setSlot = (i: number, id: string) => {
    const ids = [draft.topIds[0] ?? "", draft.topIds[1] ?? ""];
    ids[i] = id;
    setDraft({ ...draft, topIds: ids.some(Boolean) ? ids : [] });
  };
  const slotValue = (i: number) => {
    const ids = [draft.topIds[0], draft.topIds[1]];
    return ids[i] ?? "";
  };
  const save = async () => {
    setBusy(true);
    const err = await onSave(draft);
    setBusy(false);
    if (err) void dialog.alert({ title: "Chưa lưu được", message: err });
    else onClose();
  };
  return (
    <div className={s.overlay} role="dialog" aria-modal="true" aria-label="Tùy chỉnh thư viện" onClick={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className={s.box}>
        <div className={s.head}>
          <h2>Tùy chỉnh thư viện</h2>
          <button className={s.x} onClick={onClose} aria-label="Đóng" disabled={busy}>✕</button>
        </div>
        <div className={s.body}>
          <h3>Kiểu hiển thị</h3>
          <div className={s.layouts} role="radiogroup" aria-label="Kiểu hiển thị">
            {LIBRARY_LAYOUTS.map((k) => (
              <button key={k} role="radio" aria-checked={draft.layout === k} className={s.opt} onClick={() => setDraft({ ...draft, layout: k })}>
                <Preview k={k} />
                <b>{LAYOUTS[k].name}</b>
                <small>{LAYOUTS[k].hint}</small>
              </button>
            ))}
          </div>
          <h3>Khối trên cùng (thư viện video)</h3>
          <label className={s.check}>
            <input type="checkbox" checked={draft.showTop} onChange={(e) => setDraft({ ...draft, showTop: e.target.checked })} />
            Hiện khối "Hoạt động gần đây" với hai ô ngang
          </label>
          {draft.showTop && (
            <div className={s.slots}>
              {[0, 1].map((i) => {
                const v = options.find((x) => x.id === slotValue(i));
                return (
                  <div key={i} className={s.slot}>
                    <span>{i === 0 ? "Ô bên trái" : "Ô bên phải"}</span>
                    <button className={s.slotBtn} onClick={() => setPicking(i)}>
                      <span className={s.slotThumb}>{v?.thumbnailUrl ? <img src={v.thumbnailUrl} alt="" /> : <i aria-hidden>✦</i>}</span>
                      <b data-i18n-skip={v ? true : undefined}>{v ? v.title : "Tự chọn theo hoạt động gần đây"}</b>
                      <u>Đổi</u>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <div className={s.foot}>
          <button className={s.ghost} onClick={() => setDraft({ layout: "grid", showTop: true, topIds: [] })} disabled={busy}>Đặt lại mặc định</button>
          <span style={{ flex: 1 }} />
          <button className={s.ghost} onClick={onClose} disabled={busy}>Huỷ</button>
          <button className={s.primary} onClick={() => void save()} disabled={busy}>{busy ? "Đang lưu…" : "Lưu"}</button>
        </div>
      </div>
      {picking !== null && (
        <div className={s.pickOverlay} role="dialog" aria-modal="true" aria-label="Chọn video" onClick={(e) => e.target === e.currentTarget && setPicking(null)}>
          <div className={s.pickBox}>
            <div className={s.head}>
              <h2>{picking === 0 ? "Chọn video cho ô bên trái" : "Chọn video cho ô bên phải"}</h2>
              <button className={s.x} onClick={() => setPicking(null)} aria-label="Đóng">✕</button>
            </div>
            <div className={s.pickGrid}>
              <button className={s.pickItem} data-on={!slotValue(picking)} onClick={() => { setSlot(picking, ""); setPicking(null); }}>
                <span className={s.pickAuto} aria-hidden>✦</span>
                <b>Tự chọn theo hoạt động gần đây</b>
              </button>
              {options.map((v) => {
                const other = draft.topIds.includes(v.id) && slotValue(picking) !== v.id;
                return (
                  <button key={v.id} className={s.pickItem} data-on={slotValue(picking) === v.id} disabled={other} onClick={() => { setSlot(picking, v.id); setPicking(null); }}>
                    <span className={s.pickThumb}>{v.thumbnailUrl && <img src={v.thumbnailUrl} alt="" loading="lazy" />}</span>
                    <b data-i18n-skip>{v.title}</b>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
