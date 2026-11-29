"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_UPLOAD_BYTES } from "@/lib/orders/canonical";
import { Spinner } from "@/components/Spinner";
import dash from "./dashboards.module.css";
import tpl from "./templates.module.css";
import styles from "./import-orders.module.css";

interface Col { name: string; type: "string" | "number" | "date" | "boolean"; unit?: string }
interface Inspect {
  filename: string;
  sheetNames: string[];
  sheet: string;
  name: string;
  columns: Col[];
  rowCount: number;
  truncated: boolean;
  skippedBlank: number;
  sample: Record<string, string | number | boolean | null>[];
}
interface Imported { sourceId: string; rowCount: number; columns: number; replaced: boolean; truncated: boolean }

const TYPE_LABEL: Record<Col["type"], string> = { number: "Số", date: "Ngày", string: "Chữ", boolean: "Đúng/Sai" };
const nf = new Intl.NumberFormat("vi-VN");

/**
 * Tải file CSV/Excel bất kỳ làm nguồn dữ liệu (không phải file đơn hàng). Luồng: chọn file → máy chủ nhận diện kiểu cột + xem trước
 * (chưa lưu gì) → người dùng đặt tên → Lưu. Có `replaceId` thì THAY toàn bộ dòng của nguồn tải file đã có bằng file mới.
 */
export function UploadSource({ label = "+ Tải file dữ liệu", replaceId, replaceName, onDone }: { label?: string; replaceId?: string; replaceName?: string; onDone?: (id: string) => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [info, setInfo] = useState<Inspect | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<Imported | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  const close = () => {
    if (saving) return;
    setOpen(false);
    setFile(null);
    setInfo(null);
    setError("");
    setBusy(false);
    seq.current++;
    if (done) {
      router.refresh();
      onDone?.(done.sourceId);
    }
    setDone(null);
  };

  useEffect(() => {
    if (!open) return;
    // Pha bắt + stopPropagation: nằm trong hộp thoại khác thì Esc chỉ đóng lớp trên cùng.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const inspect = useCallback(async (f: File, sheet?: string) => {
    const mine = ++seq.current;
    setBusy(true);
    setError("");
    try {
      const fd = new FormData();
      fd.set("file", f);
      if (sheet) fd.set("sheet", sheet);
      const res = await fetch("/api/sources/upload", { method: "POST", body: fd });
      const json = await res.json().catch(() => ({}));
      if (mine !== seq.current) return;
      if (!res.ok) {
        setInfo(null);
        setError(json.error ?? "Không đọc được file.");
      } else {
        setInfo(json as Inspect);
        setName((cur) => cur || (replaceName ?? (json as Inspect).name));
      }
    } catch {
      if (mine === seq.current) setError("Lỗi mạng, thử lại sau.");
    } finally {
      if (mine === seq.current) setBusy(false);
    }
  }, [replaceName]);

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (f.size > MAX_UPLOAD_BYTES) return setError(`File lớn hơn ${MAX_UPLOAD_BYTES / 1024 / 1024} MB. Hãy chia nhỏ theo thời gian rồi tải từng phần.`);
    setFile(f);
    setInfo(null);
    setName("");
    void inspect(f);
  };

  const save = async () => {
    if (!file || !info) return;
    setSaving(true);
    setError("");
    try {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("mode", "import");
      fd.set("sheet", info.sheet);
      fd.set("name", name.trim() || info.name);
      if (replaceId) fd.set("replace", replaceId);
      const res = await fetch("/api/sources/upload", { method: "POST", body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) setError(json.error ?? "Không lưu được file.");
      else setDone(json as Imported);
    } catch {
      setError("Lỗi mạng, thử lại sau.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <button className={dash.ghost} onClick={() => setOpen(true)}>{label}</button>
      {open && (
        <div className={tpl.backdrop} onMouseDown={(e) => e.target === e.currentTarget && close()}>
          <div className={tpl.dialog} role="dialog" aria-modal="true" aria-labelledby="up-title">
            {saving && (
              <div className={tpl.busy}>
                <Spinner size={22} />
                <span>Đang lưu dữ liệu…</span>
              </div>
            )}
            <h2 id="up-title" className={tpl.dialogTitle}>{replaceId ? "Thay bằng file mới" : "Tải file dữ liệu"}</h2>
            {done ? (
              <>
                <p className={styles.done}>
                  {done.replaced ? `Đã thay dữ liệu bằng ${nf.format(done.rowCount)} dòng, ${done.columns} cột.` : `Đã lưu ${nf.format(done.rowCount)} dòng, ${done.columns} cột.`}
                  {done.truncated && " File dài hơn giới hạn nên chỉ lấy phần đầu."}
                </p>
                <div className={tpl.actions}>
                  <button className={dash.primary} onClick={close}>Xong</button>
                </div>
              </>
            ) : (
              <>
                {!file && (
                  <>
                    <p className={tpl.sub}>
                      {replaceId
                        ? `Chọn file mới cho nguồn "${replaceName ?? ""}". Toàn bộ dòng cũ sẽ được thay; các dashboard đang dùng nguồn này tự cập nhật.`
                        : "Chọn file Excel hoặc CSV bất kỳ. Dòng đầu là tên cột; Cerno tự nhận diện kiểu cột (số, ngày, chữ) và cho bạn xem trước trước khi lưu."}
                    </p>
                    <button
                      type="button"
                      className={`${styles.drop} ${over ? styles.dropOver : ""}`}
                      onClick={() => input.current?.click()}
                      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
                      onDragLeave={() => setOver(false)}
                      onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files[0]); }}
                    >
                      <span className={styles.dropTitle}>Bấm để chọn file hoặc kéo thả vào đây</span>
                      <span className={styles.dropHint}>Excel (.xlsx) hoặc CSV, tối đa 10 MB</span>
                    </button>
                    <input ref={input} type="file" accept=".xlsx,.csv,.txt" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
                  </>
                )}

                {file && <p className={styles.file}><b>{file.name}</b></p>}
                {busy && <p className={styles.working}><Spinner size={14} inline />Đang đọc file…</p>}

                {info && (
                  <>
                    {info.sheetNames.length > 1 && (
                      <div className={tpl.slotRow}>
                        <div className={tpl.slotLabel}>Sheet trong file</div>
                        <select className={tpl.select} value={info.sheet} disabled={busy} aria-label="Sheet trong file" onChange={(e) => file && void inspect(file, e.target.value)}>
                          {info.sheetNames.map((n) => <option key={n} value={n}>{n}</option>)}
                        </select>
                      </div>
                    )}
                    {!replaceId && (
                      <div className={tpl.slotRow}>
                        <div className={tpl.slotLabel}>Tên nguồn</div>
                        <input className={tpl.select} value={name} maxLength={120} aria-label="Tên nguồn" onChange={(e) => setName(e.target.value)} />
                      </div>
                    )}
                    <p className={styles.file}>
                      <b>{`${nf.format(info.rowCount)} dòng, ${info.columns.length} cột`}</b>
                      {info.skippedBlank > 0 && ` (bỏ ${nf.format(info.skippedBlank)} dòng trống)`}
                    </p>
                    {info.truncated && <p className={`${styles.list} ${styles.warn}`}>File dài hơn giới hạn của một nguồn nên chỉ lấy phần đầu. Hãy chia nhỏ theo thời gian nếu cần đủ dữ liệu.</p>}
                    <div style={{ overflowX: "auto", maxHeight: 260 }}>
                      <table style={{ borderCollapse: "collapse", fontSize: 12.5, width: "100%" }}>
                        <thead>
                          <tr>
                            {info.columns.map((c) => (
                              <th key={c.name} style={{ textAlign: "left", padding: "4px 8px", borderBottom: "1px solid rgba(20,22,43,.15)", whiteSpace: "nowrap" }}>
                                <span data-i18n-skip>{c.name}</span>
                                <div style={{ fontWeight: 400, opacity: 0.65 }}>{TYPE_LABEL[c.type]}{c.unit ? ` (${c.unit})` : ""}</div>
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {info.sample.map((r, i) => (
                            <tr key={i}>
                              {info.columns.map((c) => (
                                <td key={c.name} data-i18n-skip style={{ padding: "3px 8px", borderBottom: "1px solid rgba(20,22,43,.07)", whiteSpace: "nowrap" }}>{r[c.name] === null || r[c.name] === undefined ? "" : String(r[c.name])}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}

                {error && <p className={tpl.error} role="alert">{error}</p>}

                <div className={tpl.actions}>
                  {file && <button className={dash.ghost} onClick={() => { setFile(null); setInfo(null); setError(""); seq.current++; setBusy(false); }} disabled={saving}>Chọn file khác</button>}
                  <button className={dash.ghost} onClick={close} disabled={saving}>Hủy</button>
                  <button className={dash.primary} onClick={save} disabled={!info || busy || saving}>{replaceId ? "Thay dữ liệu" : "Lưu dữ liệu"}</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
