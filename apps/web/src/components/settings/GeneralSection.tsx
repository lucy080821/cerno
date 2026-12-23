"use client";

import Link from "next/link";
import { useTheme } from "@/components/shell/ThemeToggle";
import { useLang } from "@/lib/i18n/store";
import { TOUR_HREF } from "@/lib/shell/tour";
import p from "@/components/publish/publish.module.css";
import s from "./settings.module.css";

export function GeneralSection() {
  const { dark, setDark } = useTheme();
  const { lang, setLang } = useLang();
  return (
    <section className={p.panel}>
      <div className={s.line}>
        <div><b>Giao diện</b><small>Nhớ trên trình duyệt này.</small></div>
        <div className={p.chips}>
          <button type="button" className={p.chip} aria-pressed={!dark} onClick={() => setDark(false)}>☀ Sáng</button>
          <button type="button" className={p.chip} aria-pressed={dark} onClick={() => setDark(true)}>☾ Tối</button>
        </div>
      </div>
      <div className={s.line}>
        <div><b>Ngôn ngữ hiển thị</b><small>Nhớ theo tài khoản, dùng cho mọi máy bạn đăng nhập.</small></div>
        <div className={p.chips} data-i18n-skip>
          <button type="button" lang="vi" className={p.chip} aria-pressed={lang === "vi"} onClick={() => setLang("vi")}>Tiếng Việt</button>
          <button type="button" lang="en" className={p.chip} aria-pressed={lang === "en"} onClick={() => setLang("en")}>English</button>
        </div>
      </div>
      <div className={s.line}>
        <div><b>Hướng dẫn nhanh</b><small>Xem lại các nút chính, khoảng 1 phút.</small></div>
        <Link href={TOUR_HREF} className={p.chip}>Xem hướng dẫn</Link>
      </div>
    </section>
  );
}
