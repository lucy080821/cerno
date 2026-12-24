"use client";

import { create } from "zustand";
import type { VideoItem } from "@/lib/publish/types";
import { DEFAULT_LIBRARY_PREFS, type LibraryPrefs } from "@/lib/publish/library-prefs";
import { api, type UsageInfo } from "./api";

/**
 * Danh sách video dùng chung giữa trang Đăng bài và thanh bên (khối Thẻ + Dung lượng). Trang Đăng bài ghi vào sau mỗi lần tải lại;
 * thanh bên ở trang khác (Hỏi AI) tự tải một lần nếu chưa có.
 */
export const useLibraryStore = create<{ videos: VideoItem[] | null; set: (v: VideoItem[]) => void }>((set) => ({
  videos: null,
  set: (videos) => set({ videos }),
}));

let loading = false;
export function ensureLibrary() {
  if (loading || useLibraryStore.getState().videos) return;
  loading = true;
  api
    .videos()
    .then((r) => useLibraryStore.getState().set(r.videos))
    .catch(() => undefined)
    .finally(() => {
      loading = false;
    });
}

/** Gói + mức đã dùng (kênh, dung lượng): dùng chung giữa thanh bên, tab Tài khoản và Thư viện; làm mới sau khi tải lên/xoá/kết nối. */
export const useUsageStore = create<{ usage: UsageInfo | null; set: (u: UsageInfo) => void }>((set) => ({
  usage: null,
  set: (usage) => set({ usage }),
}));

let loadingUsage = false;
export function refreshUsage() {
  if (loadingUsage) return;
  loadingUsage = true;
  api
    .usage()
    .then((u) => useUsageStore.getState().set(u))
    .catch(() => undefined)
    .finally(() => {
      loadingUsage = false;
    });
}

/** Tùy chỉnh bố cục thư viện của người dùng (lưu ở tài khoản). `open` = hộp thoại Tùy chỉnh, mở từ nút ở thanh bên. */
export const useLibraryPrefs = create<{ prefs: LibraryPrefs; loaded: boolean; open: boolean; setOpen: (o: boolean) => void }>((set) => ({
  prefs: DEFAULT_LIBRARY_PREFS,
  loaded: false,
  open: false,
  setOpen: (open) => set({ open }),
}));

let prefsLoaded = false;
export function loadLibraryPrefs() {
  if (prefsLoaded) return;
  prefsLoaded = true;
  api
    .libraryPrefs()
    .then((r) => useLibraryPrefs.setState({ prefs: r.prefs, loaded: true }))
    .catch(() => {
      prefsLoaded = false;
    });
}

/** Đổi ngay trên giao diện, lưu nền; lỗi lưu thì trả message để nơi gọi báo. */
export async function saveLibraryPrefs(prefs: LibraryPrefs): Promise<string | null> {
  useLibraryPrefs.setState({ prefs });
  try {
    await api.saveLibraryPrefs(prefs);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : "Không lưu được tùy chỉnh";
  }
}
