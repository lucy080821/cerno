"use client";

import { useLang } from "@/lib/i18n/store";

/** Ảnh chụp giao diện theo ngôn ngữ đang chọn: `/img/landing/<vi|en>/<tên>.jpg` (chụp từ app, giao diện và dữ liệu mẫu cùng ngôn ngữ). */
export function LangShot({ name, alt, className, priority = false }: { name: string; alt: string; className?: string; priority?: boolean }) {
  const lang = useLang((s) => s.lang);
  return <img className={className} src={`/img/landing/${lang}/${name}.jpg`} alt={alt} width={1440} height={900} loading={priority ? "eager" : "lazy"} decoding="async" />;
}
