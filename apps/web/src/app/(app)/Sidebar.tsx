"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LogoMark } from "@/components/Logo";
import { NavIcon } from "@/components/shell/NavIcon";
import { activeKey, navFor, publishTabOf, verticalSubtitle } from "@/lib/shell/nav";
import { isPublishOnly, type VerticalId } from "@/lib/verticals/registry";
import { badgeText, initialsOf, usageRatio } from "@/lib/shell/sidebar";
import { pendingCount, useDoneTodos } from "@/lib/profit/todos-done";
import { useShell } from "@/lib/shell/store";
import { useSidebarData } from "@/lib/shell/use-sidebar";
import { useLibraryPrefs, useLibraryStore, useUsageStore, ensureLibrary, refreshUsage } from "@/components/publish/library-store";
import { formatBytes } from "@/lib/plan";
import { defaultTagColorIndex, tagCounts } from "@/lib/publish/library";
import { setTagColor, useTagColor, useTagColorStore } from "@/lib/publish/tag-colors";
import { Swatches } from "@/components/publish/TagPicker";
import styles from "./shell.module.css";

/**
 * Thanh bên của mọi trang sau đăng nhập. Nằm ở layout nên KHÔNG bị dựng lại khi chuyển trang; số liệu (tên cửa hàng, kênh, số việc,
 * số cảnh báo, gói) tải nền từ /api/shell/sidebar, không chặn việc mở trang. Bản đã tải được nhớ ở module để hiện ngay lần sau.
 */
/** Ảnh đại diện Google; chưa có hoặc tải lỗi (bị chặn, hết hạn) thì hiện chữ viết tắt như trước. */
function ShopAvatar({ url, initials }: { url: string | null; initials: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  return (
    <span className={styles.shopAvatar} aria-hidden data-i18n-skip>
      {url && !failed ? (
        // Ảnh Google đôi khi từ chối khi có Referer: gửi không kèm.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      ) : (
        initials
      )}
    </span>
  );
}
/** Khối Thẻ ở thanh bên của Đăng bài: các thẻ của thư viện đang mở (video hoặc ảnh) kèm số mục, bấm để lọc (`?tag=`). */
function PublishTags({ current, images }: { current: string; images: boolean }) {
  const all = useLibraryStore((s) => s.videos);
  const tagColor = useTagColor();
  const colorMap = useTagColorStore((st) => st.map);
  const [paint, setPaint] = useState<string | null>(null);
  const popRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!paint) return;
    const down = (e: MouseEvent) => { if (popRef.current && !popRef.current.contains(e.target as Node)) setPaint(null); };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setPaint(null);
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [paint]);
  const videos = all ? all.filter((v) => (v.kind === "image") === images) : null;
  const tags = videos ? tagCounts(videos).slice(0, 6) : [];
  return (
    <>
      <div className={styles.tagHead}>Thẻ</div>
      {videos && tags.length === 0 && <div className={styles.tagNone}>{images ? "Chưa có thẻ. Thêm thẻ ở chi tiết ảnh." : "Chưa có thẻ. Thêm thẻ ở chi tiết video."}</div>}
      {tags.map((t) => (
        <div key={t.tag} className={styles.tagRow} ref={paint === t.tag ? popRef : undefined}>
          <button
            type="button"
            className={styles.tagDotBtn}
            onClick={() => setPaint(paint === t.tag ? null : t.tag)}
            aria-label="Đổi màu thẻ"
            title="Đổi màu thẻ"
            aria-expanded={paint === t.tag}
          >
            <span className={styles.tagDot} style={{ background: tagColor(t.tag) }} aria-hidden />
          </button>
          <Link href={images ? `/publish?tab=images&tag=${encodeURIComponent(t.tag)}` : `/publish?tag=${encodeURIComponent(t.tag)}`} className={`${styles.tagItem} ${current === t.tag ? styles.tagOn : ""}`} title={t.tag}>
            <span className={styles.tagName} data-i18n-skip>{t.tag}</span>
            <span className={styles.tagCount} data-i18n-skip>{t.count}</span>
          </Link>
          {paint === t.tag && (
            <div className={styles.tagPaint}>
              <Swatches value={colorMap[t.tag] ?? defaultTagColorIndex(t.tag)} onPick={(v) => void setTagColor(t.tag, v)} />
            </div>
          )}
        </div>
      ))}
    </>
  );
}

/** Thẻ dung lượng ở cuối thanh bên của Đăng bài: dung lượng media đã dùng trên hạn mức của gói, số video và ảnh. */
function PublishStorage() {
  const all = useLibraryStore((s) => s.videos);
  const usage = useUsageStore((s) => s.usage);
  useEffect(() => { ensureLibrary(); refreshUsage(); }, []);
  if (!all) return null;
  const videos = all.filter((v) => v.kind !== "image");
  const images = all.length - videos.length;
  const used = usage?.storage.used ?? all.reduce((a, v) => a + (v.sizeBytes ?? 0), 0);
  const max = usage?.storage.max ?? 0;
  const pct = max ? Math.min(100, (used / max) * 100) : 0;
  return (
    <div className={styles.storage}>
      <div className={styles.storageRow}>
        <b>Dung lượng</b>
        <span data-i18n-skip>{max ? `${Math.round(pct)}%` : ""}</span>
      </div>
      <span className={styles.meter} aria-hidden><i style={{ width: `${pct}%` }} /></span>
      <div className={styles.storageRow}>
        <span data-i18n-skip>{max ? `${formatBytes(used)} / ${formatBytes(max)}` : formatBytes(used)}</span>
        <span>{`${videos.length} video · ${images} ảnh`}</span>
      </div>
      {usage?.plan === "free" && <Link href="/upgrade" className={styles.storageUp}>Nâng cấp để có thêm dung lượng</Link>}
    </div>
  );
}

const TREE_KEY = "cerno.shell.tree";

/** Mục có cây con: Dashboard (các dashboard mới sửa) và Nguồn dữ liệu. */
const TREE_PARENTS = new Set(["dashboards", "sources"]);

export function Sidebar({ vertical = null }: { vertical?: VerticalId | null }) {
  const pathname = usePathname();
  const nav = navFor(vertical);
  const only = isPublishOnly(vertical);
  const search = useSearchParams();
  /** Đang mở một thư viện: chỉ khi đó mới hiện Thẻ và Tùy chỉnh thư viện. */
  const tab = pathname === "/publish" ? publishTabOf(search.get("tab")) : null;
  const inLibrary = only && (tab === "library" || tab === "images");
  const active = activeKey(pathname, nav, search);
  const sb = useSidebarData(pathname, vertical);
  const closeSide = useShell((s) => s.closeSide);
  const rail = useShell((s) => s.rail);
  const toggleRail = useShell((s) => s.toggleRail);
  const doneTodos = useDoneTodos();
  const [open, setOpen] = useState<Record<string, boolean>>({ dashboards: true, sources: false });

  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(TREE_KEY) ?? "null");
      if (v && typeof v === "object") setOpen((o) => ({ ...o, ...v }));
    } catch {
      /* localStorage bị chặn */
    }
  }, []);
  const toggle = (k: string) =>
    setOpen((o) => {
      const next = { ...o, [k]: !o[k] };
      try {
        localStorage.setItem(TREE_KEY, JSON.stringify(next));
      } catch {
        /* localStorage bị chặn */
      }
      return next;
    });

  const children = (key: string): { id: string; name: string; href: string }[] =>
    !sb ? [] : key === "dashboards" ? sb.dashboards.map((d) => ({ id: d.id, name: d.name, href: `/editor/${d.id}` })) : key === "sources" ? sb.sourceList.map((d) => ({ id: d.id, name: d.name, href: "/sources" })) : [];

  return (
    <aside className={styles.side} onClick={(e) => (e.target as HTMLElement).closest("a") && closeSide()}>
      <div className={styles.card}>
        <div className={styles.head}>
          <Link href="/account" className={styles.shop} title={sb?.shop}>
            <span className={styles.shopLogo}>{sb ? <ShopAvatar url={sb.avatar} initials={initialsOf(sb.userName || sb.shop)} /> : <LogoMark size={36} />}</span>
            <span className={styles.shopText}>
              {sb ? (
                <>
                  <b data-i18n-skip>{sb.shop}</b>
                  {vertical && vertical !== "ecom" ? <span>{verticalSubtitle(vertical, sb.sources)}</span> : sb.channels ? <span data-i18n-skip>{sb.channels}</span> : <span>Chưa có dữ liệu đơn hàng</span>}
                </>
              ) : (
                <>
                  <span className={`${styles.skelLine} ${styles.skel}`} />
                  <span className={`${styles.skelLine} ${styles.skel}`} style={{ width: "60%" }} />
                </>
              )}
            </span>
          </Link>
          <button type="button" className={`${styles.iconBtn} ${styles.collapse}`} onClick={toggleRail} aria-pressed={rail} aria-label={rail ? "Mở rộng thanh bên" : "Thu gọn thanh bên"} title={rail ? "Mở rộng thanh bên" : "Thu gọn thanh bên"}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <rect x="3.5" y="4" width="17" height="16" rx="3" />
              <path d="M9.5 4v16" />
              <path d={rail ? "m13.5 9.5 2.5 2.5-2.5 2.5" : "m16 9.5-2.5 2.5 2.5 2.5"} />
            </svg>
          </button>
        </div>
        {/* App media đã có ô tìm kiếm ở thanh trên (cùng Ctrl K). */}
        {!only && (
          <button type="button" className={styles.find} onClick={() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true })); closeSide(); }} aria-label="Tìm kiếm" title="Tìm kiếm">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <span>Tìm kiếm nhanh…</span>
            <kbd aria-hidden data-i18n-skip>Ctrl K</kbd>
          </button>
        )}
        <hr className={styles.rule} />
      <nav className={styles.nav} aria-label="Điều hướng">
        {nav.map((n, i) => {
          if ("group" in n) return <div key={i} className={styles.group}>{n.group}</div>;
          const badge = n.badge && sb ? badgeText(n.badge === "todos" && sb.todoIds ? pendingCount(sb.todoIds, doneTodos) : sb[n.badge]) : null;
          const on = n.key === active;
          const kids = TREE_PARENTS.has(n.key) ? children(n.key) : [];
          const expanded = kids.length > 0 && !!open[n.key];
          return (
            <div key={n.key}>
              <div className={styles.itemRow}>
                <Link href={n.href} className={`${styles.item} ${on ? styles.on : ""}`} aria-current={on ? "page" : undefined} title={rail ? n.label : undefined}>
                  <span className={styles.icon}><NavIcon name={n.icon} /></span>
                  <span className={styles.label}>{n.label}</span>
                  {badge && <span className={styles.badge} data-i18n-skip>{badge}</span>}
                </Link>
                {kids.length > 0 && (
                  <button type="button" className={`${styles.chev} ${expanded ? styles.chevOpen : ""}`} onClick={() => toggle(n.key)} aria-expanded={expanded} aria-label={expanded ? "Thu gọn" : "Mở rộng"}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m9 6 6 6-6 6" /></svg>
                  </button>
                )}
              </div>
              {expanded && (
                <div className={styles.tree}>
                  {kids.map((k) => (
                    <Link key={k.id} href={k.href} className={styles.leaf} title={k.name}>
                      <span data-i18n-skip>{k.name}</span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {inLibrary && <PublishTags current={search.get("tag") ?? ""} images={tab === "images"} />}
        {/* Hướng dẫn riêng của subdomain đang dùng (host nào hiện hướng dẫn của host đó); mở tab mới để không rời khỏi công việc đang làm. */}
        {!only && (
          <>
            <div className={styles.group}>Trợ giúp</div>
            <Link href="/guide" target="_blank" rel="noopener" className={styles.item} title={rail ? "Hướng dẫn sử dụng" : undefined}>
              <span className={styles.icon}><NavIcon name="book" /></span>
              <span className={styles.label}>Hướng dẫn sử dụng</span>
            </Link>
          </>
        )}
      </nav>
      <div className={styles.foot}>
        {inLibrary && (
          <button className={styles.customize} onClick={() => useLibraryPrefs.getState().setOpen(true)}>
            <NavIcon name="settings" size={16} />
            <span>Tùy chỉnh thư viện</span>
          </button>
        )}
        {only && <PublishStorage />}
        {sb && !only && (
          <Link href="/upgrade" className={styles.plan}>
            <b>{sb.plan === "free" ? "Gói miễn phí" : "Gói trả phí"}</b>
            <span>{`${sb.sources} trên ${sb.maxSources} nguồn dữ liệu`}</span>
            <span className={styles.meter} aria-hidden><i style={{ width: `${Math.round(usageRatio(sb.sources, sb.maxSources) * 100)}%` }} /></span>
            {sb.plan === "free" && <span className={styles.planCta}>Nâng cấp để có báo cáo hằng ngày</span>}
          </Link>
        )}
      </div>
      </div>
    </aside>
  );
}
