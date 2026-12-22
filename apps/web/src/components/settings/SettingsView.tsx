"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Spinner } from "@/components/Spinner";
import { NavIcon, type NavIconName } from "@/components/shell/NavIcon";
import { ApiError, api } from "@/components/publish/api";
import { AiSettings } from "@/components/publish/AiSettings";
import type { MediaSettings } from "@/lib/publish/media-settings";
import type { ChannelItem } from "@/lib/publish/types";
import { AccountSection } from "./AccountSection";
import { BrandSection } from "./BrandSection";
import { GeneralSection } from "./GeneralSection";
import { NotifySection } from "./NotifySection";
import { PlanSection } from "./PlanSection";
import { TimesSection } from "./TimesSection";
import p from "@/components/publish/publish.module.css";
import s from "./settings.module.css";

const SECTIONS: { id: string; label: string; hint: string; icon: NavIconName }[] = [
  { id: "general", label: "Chung", hint: "Giao diện và ngôn ngữ", icon: "settings" },
  { id: "posting", label: "Đăng bài", hint: "Giờ đăng ưa thích", icon: "calendar" },
  { id: "ai", label: "AI và thương hiệu", hint: "Hồ sơ thương hiệu, key AI", icon: "sparkle" },
  { id: "notify", label: "Thông báo email", hint: "Bài lỗi, kết nối sắp hết hạn", icon: "bell" },
  { id: "plan", label: "Gói và dung lượng", hint: "Mức đã dùng, gia hạn", icon: "box" },
  { id: "account", label: "Hồ sơ và tài khoản", hint: "Thông tin, xóa tài khoản", icon: "link" },
];

export interface SettingsData {
  settings: MediaSettings;
  channels: ChannelItem[];
  onSaved: (s: MediaSettings) => void;
}

/** Trang Cài đặt: menu bên trái, nội dung mục đang chọn bên phải (`?s=`). */
export function SettingsView({ name, email, google }: { name: string; email: string; google: boolean }) {
  const wanted = useSearchParams().get("s");
  const cur = SECTIONS.find((x) => x.id === wanted) ?? SECTIONS[0]!;
  const [data, setData] = useState<{ settings: MediaSettings; channels: ChannelItem[]; migrationNeeded?: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.settings().then(setData).catch((e) => setError(e instanceof ApiError ? e.message : "Không tải được cài đặt."));
  }, []);

  const needsData = cur.id === "posting" || cur.id === "ai" || cur.id === "notify";
  const props: SettingsData | null = data && { ...data, onSaved: (settings) => setData((d) => d && { ...d, settings }) };
  return (
    <div className={s.wrap}>
      <nav className={s.menu} aria-label="Các mục cài đặt">
        {SECTIONS.map((x) => (
          <Link key={x.id} href={`/settings?s=${x.id}`} scroll={false} className={s.item} aria-current={x.id === cur.id ? "page" : undefined}>
            <NavIcon name={x.icon} size={17} />
            <span><b>{x.label}</b><small>{x.hint}</small></span>
          </Link>
        ))}
      </nav>
      <div className={s.content}>
        <h2 className={s.title}>{cur.label}</h2>
        {needsData && error && <div className={`${p.notice} ${p.err}`} role="alert">{error}</div>}
        {needsData && data?.migrationNeeded && <div className={`${p.notice} ${p.warn}`}>Cần chạy migration 0051_media_settings.sql trên Supabase để lưu các cài đặt này.</div>}
        {needsData && !data && !error && <Spinner />}
        {cur.id === "general" && <GeneralSection />}
        {cur.id === "posting" && props && <TimesSection {...props} />}
        {cur.id === "ai" && props && <BrandSection {...props} />}
        {cur.id === "ai" && <AiSettings />}
        {cur.id === "notify" && props && <NotifySection {...props} />}
        {cur.id === "plan" && <PlanSection />}
        {cur.id === "account" && <AccountSection name={name} email={email} google={google} />}
      </div>
    </div>
  );
}
