"use client";

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Chọn một Google Sheet bằng Google Picker (scope drive.file: chỉ file người dùng chọn mới đọc được). Chạy ở trình duyệt. */
declare global {
  interface Window {
    gapi?: any;
    google?: any;
  }
}

let pickerReady: Promise<void> | null = null;
function loadPicker(): Promise<void> {
  pickerReady ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://apis.google.com/js/api.js";
    s.onload = () => window.gapi.load("picker", { callback: () => resolve() });
    s.onerror = () => {
      pickerReady = null;
      reject(new Error("Không tải được Google Picker"));
    };
    document.head.appendChild(s);
  });
  return pickerReady;
}

export interface PickedSheet {
  id: string;
  name: string;
}

/** Access token ngắn hạn của người đang đăng nhập. */
async function googleToken(): Promise<string> {
  const r = await fetch("/api/google/token", { cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "Không lấy được quyền Google");
  return j.accessToken as string;
}

const KEY = process.env.NEXT_PUBLIC_GOOGLE_API_KEY;
const APP = process.env.NEXT_PUBLIC_GOOGLE_APP_ID;
/** Chưa đặt khoá Picker lúc build thì ẩn nút nhập từ Drive. */
export const driveReady = !!KEY && !!APP;
/** Số file chọn được mỗi lần. */
const MAX_PICK = 20;

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
}

/** Chọn nhiều video/ảnh trong Google Drive (kể cả được chia sẻ và bộ nhớ dùng chung). Đóng hộp thì trả rỗng. */
export async function pickDriveFiles(mimeTypes: string[]): Promise<DriveFile[]> {
  const token = await googleToken();
  await loadPicker();
  const g = window.google.picker;
  return new Promise((resolve) => {
    const view = () => new g.DocsView(g.ViewId.DOCS).setMimeTypes(mimeTypes.join(",")).setIncludeFolders(true).setMode(g.DocsViewMode.GRID);
    new g.PickerBuilder()
      .addView(view())
      .addView(view().setEnableDrives(true))
      .enableFeature(g.Feature.MULTISELECT_ENABLED)
      .enableFeature(g.Feature.SUPPORT_DRIVES)
      .setMaxItems(MAX_PICK)
      .setOAuthToken(token)
      .setDeveloperKey(KEY)
      .setAppId(APP)
      .setCallback((data: any) => {
        if (data.action === g.Action.CANCEL) return resolve([]);
        if (data.action !== g.Action.PICKED) return;
        resolve(data.docs.map((d: any) => ({ id: d.id, name: d.name, mimeType: d.mimeType, sizeBytes: Number(d.sizeBytes) || 0 })));
      })
      .build()
      .setVisible(true);
  });
}

/** Tải một file đã chọn từ Drive thẳng về trình duyệt (không qua máy chủ Cerno). Lấy token mới cho từng file vì token chỉ sống khoảng một giờ. */
export async function downloadDriveFile(f: DriveFile, onProgress: (pct: number) => void): Promise<File> {
  const token = await googleToken();
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("GET", `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(f.id)}?alt=media&supportsAllDrives=true`);
    x.setRequestHeader("Authorization", `Bearer ${token}`);
    x.responseType = "blob";
    x.onprogress = (e) => {
      const total = e.lengthComputable ? e.total : f.sizeBytes;
      if (total) onProgress(Math.min(100, Math.round((e.loaded / total) * 100)));
    };
    x.onload = () => {
      if (x.status === 200) return resolve(new File([x.response as Blob], f.name, { type: f.mimeType }));
      reject(new Error(x.status === 403 || x.status === 404 ? "Google Drive không cho tải file này. Chủ file có thể đã chặn tải xuống." : "Không tải được file từ Google Drive, thử lại nhé."));
    };
    x.onerror = () => reject(new Error("Không tải được file từ Google Drive, thử lại nhé."));
    x.send();
  });
}

/** Mở hộp chọn Sheet. Trả null nếu người dùng đóng hộp mà không chọn. Ném lỗi (tiếng Việt) nếu không lấy được quyền Google. */
export async function pickSpreadsheet(apiKey: string, appId: string): Promise<PickedSheet | null> {
  const token = await googleToken();
  await loadPicker();
  const g = window.google.picker;
  return new Promise<PickedSheet | null>((resolve) => {
    const view = new g.DocsView(g.ViewId.SPREADSHEETS).setMode(g.DocsViewMode.LIST);
    new g.PickerBuilder()
      .addView(view)
      .setOAuthToken(token)
      .setDeveloperKey(apiKey)
      .setAppId(appId)
      .setCallback((data: any) => {
        if (data.action === g.Action.CANCEL) return resolve(null);
        if (data.action !== g.Action.PICKED) return;
        const doc = data.docs[0] as { id: string; name: string };
        resolve({ id: doc.id, name: doc.name });
      })
      .build()
      .setVisible(true);
  });
}

/** Danh sách tab của một Sheet đã chọn. */
export async function listSheetTabs(spreadsheetId: string): Promise<string[]> {
  const r = await fetch(`/api/google/tabs?spreadsheetId=${encodeURIComponent(spreadsheetId)}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "Không đọc được file.");
  return j.tabs as string[];
}
