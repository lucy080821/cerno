"use client";

import { useEffect } from "react";
import { create } from "zustand";

const KEY = "cerno-theme";

/** Sáng/tối dùng chung giữa nút ở thanh trên và trang Cài đặt. */
export const useTheme = create<{ dark: boolean; setDark: (dark: boolean) => void }>((set) => ({
  dark: false,
  setDark: (dark) => {
    localStorage.setItem(KEY, dark ? "dark" : "light");
    set({ dark });
  },
}));

/** Nút đổi sáng/tối. Giao diện tối chỉ bật khi khung app đang mở (gỡ thuộc tính khi rời), CSS ở globals.css. */
export function ThemeToggle() {
  const { dark, setDark } = useTheme();
  useEffect(() => { useTheme.setState({ dark: localStorage.getItem(KEY) === "dark" }); }, []);
  useEffect(() => {
    const root = document.documentElement;
    if (dark) root.dataset.theme = "dark"; else delete root.dataset.theme;
    return () => { delete root.dataset.theme; };
  }, [dark]);
  return (
    <button type="button" className="themeBtn" onClick={() => setDark(!dark)} aria-pressed={dark} aria-label="Giao diện tối" title={dark ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"}>
      {dark ? "☀" : "☾"}
    </button>
  );
}
