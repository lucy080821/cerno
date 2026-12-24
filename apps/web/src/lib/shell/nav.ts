import type { NavIconName } from "@/components/shell/NavIcon";
import { isPublishOnly, type VerticalId } from "@/lib/verticals/registry";
import { PLATFORM_NAME, VISIBLE_PLATFORMS } from "@/lib/publish/types";

/** Mục điều hướng của thanh bên (dùng chung giữ chỗ khi đang tải và bản thật). */
export type BadgeKey = "todos" | "alertsFiring";
export interface NavItem {
  key: string;
  href: string;
  label: string;
  icon: NavIconName;
  badge?: BadgeKey;
}
export type NavEntry = { group: string } | NavItem;

export const NAV: NavEntry[] = [
  { key: "overview", href: "/overview", label: "Tổng quan", icon: "home" },
  { group: "Dữ liệu" },
  { key: "sources", href: "/sources", label: "Nguồn dữ liệu", icon: "database" },
  { key: "orders", href: "/orders", label: "Đơn hàng", icon: "list" },
  { key: "products", href: "/products", label: "Sản phẩm và giá vốn", icon: "box" },
  { key: "costs", href: "/costs", label: "Chi phí", icon: "wallet" },
  { group: "Phân tích" },
  { key: "dashboards", href: "/dashboards", label: "Dashboard", icon: "grid" },
  { key: "profit", href: "/profit", label: "Lãi lỗ", icon: "trend" },
  { key: "returns", href: "/returns", label: "Hoàn và hủy", icon: "return" },
  { key: "ai", href: "/ai", label: "Hỏi AI", icon: "sparkle" },
  { group: "Hành động" },
  { key: "todos", href: "/todos", label: "Việc cần làm", icon: "check", badge: "todos" },
  { key: "alerts", href: "/alerts", label: "Cảnh báo", icon: "bell", badge: "alertsFiring" },
  { key: "reports", href: "/reports", label: "Báo cáo định kỳ", icon: "mail" },
  { group: "Chia sẻ" },
  { key: "templates", href: "/templates", label: "Mẫu dashboard", icon: "templates" },
  { key: "sharing", href: "/sharing", label: "Chia sẻ và nhúng", icon: "share" },
];

/**
 * Menu thiết kế riêng cho từng subdomain: cùng khung (trang chủ → nguồn dữ liệu → phân tích → việc cần làm → chia sẻ) nhưng tên nhóm,
 * tên mục và icon theo nghiệp vụ của vertical đó. Mục luôn trỏ tới trang có thật và GIỮ NGUYÊN `key` của menu gốc (thanh bên dùng key để
 * mở cây con của Dashboard/Nguồn dữ liệu và để tính huy hiệu). Bán hàng (ecom) và host gốc dùng `NAV` đầy đủ. Mọi chữ cần bản dịch ở
 * lib/i18n/en/apps.ts.
 */
type Spec = [key: string, href: string, label: string, icon: NavIconName, badge?: BadgeKey];
/** `home` = trang đầu của subdomain trong app (Phân tích, `entry` của registry); người đã đăng nhập luôn vào đây thay vì trang giới thiệu "/". */
const build = (home: [label: string, icon: NavIconName], groups: [string, Spec[]][]): NavEntry[] => [
  { key: "home", href: "/insights", label: home[0], icon: home[1] },
  ...groups.flatMap(([group, specs]): NavEntry[] => [{ group }, ...specs.map(([key, href, label, icon, badge]): NavItem => ({ key, href, label, icon, ...(badge ? { badge } : {}) }))]),
];

const VERTICAL_NAV: Record<Exclude<VerticalId, "ecom">, NavEntry[]> = {
  ad: build(["Phân tích chi tiêu", "trend"], [
    ["Báo cáo quảng cáo", [["sources", "/sources", "Báo cáo đã tải", "database"], ["templates", "/templates", "Mẫu báo cáo quảng cáo", "templates"]]],
    ["Hiệu quả", [["dashboards", "/dashboards", "Dashboard hiệu quả", "grid"], ["ai", "/ai", "Hỏi AI về quảng cáo", "sparkle"]]],
    ["Tối ưu", [["todos", "/todos", "Việc cần tối ưu", "check", "todos"], ["alerts", "/alerts", "Cảnh báo chi tiêu", "bell", "alertsFiring"], ["reports", "/reports", "Báo cáo gửi khách", "mail"]]],
    ["Chia sẻ", [["sharing", "/sharing", "Chia sẻ và nhúng", "share"]]],
  ]),
  social: build(["Phân tích kênh", "trend"], [
    ["Nội dung", [["publish", "/publish", "Đăng bài", "send"]]],
    ["Kênh của bạn", [["sources", "/sources", "Kênh và số liệu", "database"], ["templates", "/templates", "Mẫu dashboard kênh", "templates"]]],
    ["Tăng trưởng", [["dashboards", "/dashboards", "Dashboard kênh", "grid"], ["ai", "/ai", "Hỏi AI về nội dung", "sparkle"]]],
    ["Hành động", [["todos", "/todos", "Việc cần làm cho kênh", "check", "todos"], ["alerts", "/alerts", "Cảnh báo tương tác", "bell", "alertsFiring"], ["reports", "/reports", "Báo cáo tuần", "mail"]]],
    ["Chia sẻ", [["sharing", "/sharing", "Chia sẻ với đội", "share"]]],
  ]),
  digital: build(["Phân tích website và SEO", "trend"], [
    ["Nguồn dữ liệu", [["sources", "/sources", "GA4 và Search Console", "database"], ["templates", "/templates", "Mẫu website và SEO", "templates"]]],
    ["Phân tích", [["dashboards", "/dashboards", "Dashboard website", "grid"], ["ai", "/ai", "Hỏi AI về lượt truy cập", "sparkle"]]],
    ["Cải thiện", [["todos", "/todos", "Việc cần làm SEO", "check", "todos"], ["alerts", "/alerts", "Cảnh báo lượt truy cập", "bell", "alertsFiring"], ["reports", "/reports", "Báo cáo hằng tuần", "mail"]]],
    ["Chia sẻ", [["sharing", "/sharing", "Chia sẻ với khách hàng", "share"]]],
  ]),
};

/** Subdomain đang chỉ còn tính năng Đăng bài (xem PUBLISH_ONLY): thanh bên chỉ có Đăng bài và Hỏi AI về media. */
/** Các tab của trang /publish nằm ở thanh bên (`?tab=`); thư viện video là mặc định nên href không có query. */
export const PUBLISH_TABS = ["library", "images", "ideas", "calendar", "posts", "analytics", "accounts"] as const;
export type PublishTab = (typeof PUBLISH_TABS)[number];
export const publishHref = (t: PublishTab): string => (t === "library" ? "/publish" : `/publish?tab=${t}`);
export function publishTabOf(param: string | null | undefined): PublishTab {
  return (PUBLISH_TABS as readonly string[]).includes(param ?? "") ? (param as PublishTab) : "library";
}
/** Xếp theo việc người dùng làm: chuẩn bị nội dung → đăng và theo dõi → cài đặt. Ít nhóm để laptop 768px thấy đủ mục, không phải cuộn. */
const PUBLISH_NAV: NavEntry[] = [
  { group: "Kho nội dung" },
  { key: "publish", href: publishHref("library"), label: "Thư viện video", icon: "film" },
  { key: "publish-images", href: publishHref("images"), label: "Thư viện ảnh", icon: "image" },
  { key: "edit", href: "/edit", label: "Sửa video", icon: "scissors" },
  { key: "publish-ideas", href: publishHref("ideas"), label: "Ý tưởng video", icon: "bulb" },
  { key: "ai", href: "/ai", label: "Hỏi AI về media", icon: "sparkle" },
  { group: "Đăng bài" },
  { key: "publish-calendar", href: publishHref("calendar"), label: "Lịch đăng", icon: "calendar" },
  { key: "publish-posts", href: publishHref("posts"), label: "Trạng thái và số liệu", icon: "check" },
  { key: "publish-analytics", href: publishHref("analytics"), label: "Phân tích", icon: "trend" },
  { key: "publish-accounts", href: publishHref("accounts"), label: "Tài khoản", icon: "link" },
  { group: "Hệ thống" },
  { key: "settings", href: "/settings", label: "Cài đặt", icon: "settings" },
];

export function navFor(vertical: VerticalId | null): NavEntry[] {
  if (!vertical || vertical === "ecom") return NAV;
  if (isPublishOnly(vertical)) return PUBLISH_NAV;
  return VERTICAL_NAV[vertical];
}

/** Dòng phụ dưới tên trong thẻ đầu thanh bên: bán hàng hiện các kênh có đơn, các subdomain khác nói về dữ liệu của chính nó. */
export function verticalSubtitle(vertical: VerticalId, sources: number): string {
  if (vertical === "ad") return sources > 0 ? `${sources} nguồn báo cáo quảng cáo` : "Chưa tải báo cáo quảng cáo";
  if (isPublishOnly(vertical)) return VISIBLE_PLATFORMS.map((p) => PLATFORM_NAME[p]).join(" · ");
  if (vertical === "social") return sources > 0 ? `${sources} nguồn dữ liệu kênh` : "Chưa có dữ liệu kênh";
  if (vertical === "digital") return sources > 0 ? `${sources} nguồn dữ liệu website` : "Chưa có dữ liệu website";
  return "";
}

/** Mục nào đang mở theo đường dẫn hiện tại (trang con cũng tính, vd /orders?filter=… cùng /orders). */
export function activeKey(pathname: string | null, nav: NavEntry[] = NAV, search: string | URLSearchParams | null = null): string | null {
  if (!pathname) return null;
  const params = typeof search === "string" ? new URLSearchParams(search) : search ?? new URLSearchParams();
  const hits = nav.filter((n): n is NavItem => {
    if (!("href" in n)) return false;
    const base = n.href.split("?")[0]!;
    return pathname === base || pathname.startsWith(`${base}/`);
  });
  // Nhiều mục cùng một đường dẫn (các tab của /publish): chọn mục có query khớp, không có thì mục không query.
  const withQuery = hits.find((n) => {
    const q = new URLSearchParams(n.href.split("?")[1] ?? "");
    return [...q].length > 0 && [...q].every(([k, v]) => params.get(k) === v);
  });
  return (withQuery ?? hits.find((n) => !n.href.includes("?")) ?? hits[0])?.key ?? null;
}
