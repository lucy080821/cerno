"use client";

import { useEffect } from "react";
import Link from "next/link";
import { loadLibraryPrefs, saveLibraryPrefs, useLibraryPrefs } from "@/components/publish/library-store";
import { useTheme } from "@/components/shell/ThemeToggle";
import { useDialog } from "@/components/ui/DialogProvider";
import { useLang } from "@/lib/i18n/store";
import { TOUR_HREF } from "@/lib/shell/tour";
import p from "@/components/publish/publish.module.css";
import s from "./settings.module.css";

export function GeneralSection() {
  const { dark, setDark } = useTheme();
  const { lang, setLang } = useLang();
  const dialog = useDialog();
  const { prefs, loaded } = useLibraryPrefs();
  useEffect(loadLibraryPrefs, []);
  const setHoverPlay = async (hoverPlay: boolean) => {
    const err = await saveLibraryPrefs({ ...prefs, hoverPlay });
    if (!err) return;
    useLibraryPrefs.setState({ prefs });
    void dialog.alert({ title: "Chưa lưu được", message: err });
  };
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
        <label htmlFor="hover-play"><b>Phát video khi rê chuột</b><small>Rê chuột vào video trong thư viện thì video phát không tiếng. Không chạy khi máy của bạn đang bật giảm chuyển động.</small></label>
        <label className={p.switch}>
          {/* Chưa đọc được cài đặt cũ thì khoá: lưu lúc này sẽ đè bố cục thư viện bằng mặc định. */}
          <input id="hover-play" type="checkbox" checked={prefs.hoverPlay} disabled={!loaded} onChange={(e) => void setHoverPlay(e.target.checked)} />
          <span className={p.track} aria-hidden />
        </label>
      </div>
      <div className={s.line}>
        <div><b>Hướng dẫn nhanh</b><small>Xem lại các nút chính, khoảng 1 phút.</small></div>
        <Link href={TOUR_HREF} className={p.chip}>Xem hướng dẫn</Link>
      </div>
    </section>
  );
}
