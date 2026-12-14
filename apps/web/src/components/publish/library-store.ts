"use client";

import { create } from "zustand";
import type { VideoItem } from "@/lib/publish/types";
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
