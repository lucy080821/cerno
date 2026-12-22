"use client";

import { useState } from "react";
import { ApiError, api } from "@/components/publish/api";
import type { MediaSettings } from "@/lib/publish/media-settings";

/** Lưu một mục cài đặt: trạng thái bận, câu báo kết quả, và trả bản đã lưu cho trang. */
export function useSave(onSaved: (s: MediaSettings) => void) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  async function save(v: Parameters<typeof api.saveSettings>[0]): Promise<boolean> {
    setBusy(true);
    setMsg(null);
    try {
      onSaved((await api.saveSettings(v)).settings);
      setMsg({ text: "Đã lưu.", tone: "ok" });
      return true;
    } catch (e) {
      setMsg({ text: e instanceof ApiError ? e.message : "Không lưu được cài đặt.", tone: "err" });
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, msg, setMsg, save };
}
