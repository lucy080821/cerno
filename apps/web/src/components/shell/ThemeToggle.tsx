"use client";

import { useEffect, useState } from "react";

const KEY = "cerno-theme";

/** Nút đổi sáng/tối. Giao diện tối chỉ bật khi khung app đang mở (gỡ thuộc tính khi rời), CSS ở globals.css. */
export function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => { setDark(localStorage.getItem(KEY) === "dark"); }, []);
  useEffect(() => {
    const root = document.documentElement;
    if (dark) root.dataset.theme = "dark"; else delete root.dataset.theme;
    return () => { delete root.dataset.theme; };
  }, [dark]);
  const flip = () => { const n = !dark; setDark(n); localStorage.setItem(KEY, n ? "dark" : "light"); };
  return (
    <button type="button" className="themeBtn" onClick={flip} aria-pressed={dark} aria-label="Giao diện tối" title={dark ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"}>
      {dark ? "☀" : "☾"}
    </button>
  );
}
