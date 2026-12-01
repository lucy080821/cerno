"use client";

import { useEffect, useState } from "react";
import { appHref, configuredRootDomain, type Loc } from "@/lib/verticals/registry";
import { appTiles } from "@/lib/verticals/tiles";
import { AppIcon } from "./AppIcons";
import styles from "./apps.module.css";

const LAST_COOKIE = "cerno_last_app";

/**
 * Bảng chọn ứng dụng: lưới ô vuông biểu tượng + tên. Bấm ô chuyển tới subdomain của vertical (cookie đăng nhập dùng chung nên vẫn
 * đăng nhập). `loc` do server truyền xuống để link dựng ở server và trình duyệt giống nhau. Ứng dụng chưa làm hiện mờ "Sắp có".
 * Ứng dụng dùng gần nhất nhớ bằng cookie dùng chung (localStorage riêng từng subdomain nên không dùng được).
 */
export function AppLauncher({ loc, cookieDomain }: { loc: Loc; cookieDomain: string | null }) {
  const root = configuredRootDomain();
  // Link tính từ `loc` (server truyền xuống) và tên miền gốc đã nhúng lúc build: server và trình duyệt cho cùng kết quả, không lệch khi hydrate.
  const [last, setLast] = useState<string | null>(null);
  useEffect(() => {
    const m = document.cookie.match(new RegExp(`(?:^|; )${LAST_COOKIE}=([^;]*)`));
    if (m) setLast(decodeURIComponent(m[1]!));
  }, []);

  function remember(id: string) {
    const domain = cookieDomain ? `; domain=${cookieDomain}` : "";
    document.cookie = `${LAST_COOKIE}=${encodeURIComponent(id)}${domain}; path=/; max-age=31536000; samesite=lax`;
  }

  return (
    <div className={styles.grid}>
      {appTiles().map((t) => {
        const inner = (
          <>
            <span className={styles.icon}><AppIcon id={t.id} c={t.accent} /></span>
            <span className={styles.name}>{t.name}</span>
            <span className={styles.blurb}>{t.blurb}</span>
            {t.status === "soon" && <span className={styles.badge}>Sắp có</span>}
            {t.status === "live" && last === t.id && <span className={`${styles.badge} ${styles.recent}`}>Dùng gần đây</span>}
          </>
        );
        if (t.status === "soon") {
          return <div key={t.id} className={styles.tile} aria-disabled="true">{inner}</div>;
        }
        const href = appHref(t.vertical, t.path, loc, root) ?? t.path;
        return (
          <a key={t.id} className={styles.tile} href={href} onClick={() => remember(t.id)}>
            {inner}
          </a>
        );
      })}
    </div>
  );
}

/** Nút "lưới 9 chấm" ở thanh trên: mở nhanh bảng chọn ứng dụng (luôn ở host gốc). */
export function AppGridLink() {
  const [href, setHref] = useState("/apps");
  useEffect(() => {
    const { protocol, hostname, port } = window.location;
    setHref(appHref(null, "/apps", { protocol, hostname, port }, configuredRootDomain()) ?? "/apps");
  }, []);
  return (
    <a href={href} className={styles.gridBtn} aria-label="Mở bảng chọn ứng dụng" title="Các ứng dụng của Cerno">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        {[5, 12, 19].flatMap((x) => [5, 12, 19].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.9" />))}
      </svg>
    </a>
  );
}
