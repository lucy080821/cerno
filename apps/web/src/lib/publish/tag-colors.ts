"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { MAX_TAG_COLORS, cleanTagColors, tagColor, type TagColorMap, type TagColorValue } from "./library";

/**
 * Màu thẻ người dùng chọn ở thư viện Đăng bài. Lưu ở trình duyệt (localStorage, hiện ngay) và ở TÀI KHOẢN
 * (`user_metadata.tagColors` của Supabase Auth) để máy khác cũng thấy đúng màu. Bản của tài khoản thắng khi tải xong.
 * Mọi lỗi đều bỏ qua: khi đó chỉ dựa vào trình duyệt.
 */
const KEY = "cerno.publish.tagColors";

async function client() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return null;
  const { createClient } = await import("@/lib/supabase/client");
  return createClient();
}

function readLocal(): TagColorMap {
  try {
    return cleanTagColors(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return cleanTagColors(null);
  }
}

function writeLocal(map: TagColorMap) {
  try {
    localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    /* bỏ qua */
  }
}

export const useTagColorStore = create<{ map: TagColorMap; ready: boolean }>(() => ({ map: cleanTagColors(null), ready: false }));

let started = false;
/** Nạp màu thẻ một lần (trình duyệt trước, tài khoản sau). */
export function ensureTagColors() {
  if (started || typeof window === "undefined") return;
  started = true;
  useTagColorStore.setState({ map: readLocal(), ready: true });
  void (async () => {
    try {
      const sb = await client();
      if (!sb) return;
      const { data } = await sb.auth.getSession();
      const raw = data.session?.user?.user_metadata?.tagColors;
      if (raw === undefined) return;
      const map = cleanTagColors(raw);
      useTagColorStore.setState({ map });
      writeLocal(map);
    } catch {
      /* bỏ qua */
    }
  })();
}

/** Đặt màu cho một thẻ: số thứ tự trong bảng màu, màu tự chọn `#rrggbb`, hoặc `null` = về màu mặc định. */
export async function setTagColor(tag: string, index: TagColorValue | null): Promise<void> {
  const cur = useTagColorStore.getState().map;
  const next: TagColorMap = Object.assign(Object.create(null), cur);
  if (index === null) delete next[tag];
  else next[tag] = index;
  const keys = Object.keys(next);
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_TAG_COLORS))) delete next[k];
  useTagColorStore.setState({ map: next });
  writeLocal(next);
  try {
    const sb = await client();
    if (!sb) return;
    const { data } = await sb.auth.getSession();
    if (!data.session?.user) return;
    await sb.auth.updateUser({ data: { tagColors: { ...next } } });
  } catch {
    /* vẫn nhớ ở trình duyệt */
  }
}

/** Hàm lấy màu thẻ theo bảng màu hiện tại (component vẽ lại khi người dùng đổi màu). */
export function useTagColor(): (tag: string) => string {
  const map = useTagColorStore((s) => s.map);
  useEffect(() => ensureTagColors(), []);
  return (tag: string) => tagColor(tag, map);
}
