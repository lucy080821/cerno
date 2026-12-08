"use client";

import { create } from "zustand";
import type { VideoItem } from "@/lib/publish/types";
import { api } from "./api";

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
