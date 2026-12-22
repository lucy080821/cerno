/**
 * Registry các vertical (nguồn duy nhất): tên, màu nhấn, trạng thái, trang vào. Bảng chọn ứng dụng, theme, middleware
 * đều đọc từ đây. Kế hoạch đầy đủ ở docs/verticals.md.
 *
 * Màu nhấn tránh xanh lá/đỏ/vàng cam vì các màu đó đang mang nghĩa lãi/lỗ/cảnh báo trong KPI và biểu đồ.
 */
export type VerticalId = "ecom" | "ad" | "social" | "digital";

export interface Vertical {
  id: VerticalId;
  /** Tên hiển thị (tiếng Việt; bản tiếng Anh ở lib/i18n/en/apps.ts). */
  name: string;
  blurb: string;
  /** Màu nhấn của vertical (thay cho `--brand-a` trong khung của vertical đó). */
  accent: string;
  /** `live` = đã dùng được; `soon` = có subdomain nhưng chưa làm xong (hiện mờ "Sắp có" ở bảng chọn ứng dụng). */
  status: "live" | "soon";
  /**
   * Trang giới thiệu của subdomain cho người CHƯA đăng nhập ở `/`: `app` = trang giới thiệu chung của Cerno (ecom),
   * `landing` = trang giới thiệu riêng của vertical (app/vertical/[id]). Người đã đăng nhập luôn vào thẳng `entry`, không qua trang này.
   */
  home: "app" | "landing";
  /** Trang đầu tiên (có thanh bên) khi vào vertical: bảng chọn ứng dụng, đăng nhập xong và logo đều đưa tới đây. */
  entry: string;
}

export const VERTICALS: readonly Vertical[] = [
  { id: "ecom", name: "Bán hàng", blurb: "Lãi từng đơn Shopee, TikTok Shop, Lazada, Facebook", accent: "#2563eb", status: "live", home: "app", entry: "/overview" },
  { id: "ad", name: "Quảng cáo", blurb: "Chi phí, CTR, CPA, ROAS theo chiến dịch", accent: "#1d4ed8", status: "live", home: "landing", entry: "/insights" },
  { id: "social", name: "Mạng xã hội", blurb: "Đăng video lên Facebook, YouTube, TikTok cùng lúc hoặc hẹn giờ", accent: "#db2777", status: "live", home: "landing", entry: "/publish" },
  { id: "digital", name: "Website và SEO", blurb: "Lượt truy cập, từ khóa, tỷ lệ thoát, chuyển đổi", accent: "#0891b2", status: "live", home: "landing", entry: "/insights" },
];

/**
 * Subdomain đang TẠM CHỈ CÒN MỘT tính năng (social: Đăng bài ở /publish). Ở đó thanh bên, ô tìm kiếm, trang giới thiệu và middleware chỉ
 * để lại tính năng đó; các trang khác (phân tích, nguồn dữ liệu, dashboard, Hỏi AI, cảnh báo, báo cáo...) vẫn còn trong mã nhưng bị ẩn
 * và mọi đường dẫn tới chúng chuyển về `entry`. Muốn bật lại đầy đủ: bỏ vertical khỏi tập này và đổi `entry` của nó về "/insights".
 */
export const PUBLISH_ONLY: ReadonlySet<VerticalId> = new Set<VerticalId>(["social"]);
export const isPublishOnly = (v: VerticalId | null | undefined): boolean => !!v && PUBLISH_ONLY.has(v);

/** Trang (đường dẫn đầu tiên) subdomain publish-only còn cho vào; còn lại chuyển về `entry`. */
export const PUBLISH_ONLY_PATHS = ["/publish", "/edit", "/ai", "/apps", "/account", "/settings"] as const;

/**
 * Cerno là APP QUẢN LÝ MEDIA (12/2026): mọi host (tên miền gốc và mọi subdomain) chạy như subdomain social ở chế độ chỉ Đăng bài.
 * Các tính năng lãi từng đơn, dashboard, phân tích... bị ẩn (mã vẫn còn). Trang `/` của mọi host là trang giới thiệu app media (app/page.tsx).
 * Muốn bật lại các ứng dụng cũ: đặt `MEDIA_APP = false` (mỗi host lại theo vertical của nó như trước).
 */
export const MEDIA_APP = true;
/** Vertical dùng cho giao diện/quyền truy cập: ở chế độ app media luôn là "social", không thì đúng vertical của host. */
export const appVertical = (hostVertical: VerticalId | null): VerticalId | null => (MEDIA_APP ? "social" : hostVertical);
/** Trang đầu khi đã đăng nhập ở chế độ app media. */
export const MEDIA_ENTRY = "/publish";
/** Đường dẫn còn mở ở chế độ app media (không có bảng chọn ứng dụng). */
export const MEDIA_PATHS = ["/publish", "/edit", "/ai", "/account", "/settings"] as const;

const IDS = new Set<string>(VERTICALS.map((v) => v.id));

export function isVerticalId(v: unknown): v is VerticalId {
  return typeof v === "string" && IDS.has(v);
}

export function verticalById(id: VerticalId): Vertical {
  return VERTICALS.find((v) => v.id === id)!;
}

/** Bỏ cổng và chữ hoa: "Ecom.Cerno.Cloud:443" → "ecom.cerno.cloud". */
export function cleanHost(host: string | null | undefined): string {
  return (host ?? "").split(",")[0]!.trim().toLowerCase().replace(/:\d+$/, "");
}

/** Tên miền gốc của một host: dev (`*.localhost`) → "localhost"; ngược lại lấy từ cấu hình, host lạ thì null. */
export function rootOf(host: string, configuredRoot: string | null): string | null {
  const h = cleanHost(host);
  if (h === "localhost" || h.endsWith(".localhost")) return "localhost";
  const root = configuredRoot ? cleanHost(configuredRoot) : null;
  if (root && (h === root || h.endsWith(`.${root}`))) return root;
  return null;
}

/**
 * Tên miền gốc cấu hình: NEXT_PUBLIC_ROOT_DOMAIN, không có thì lấy host của NEXT_PUBLIC_SITE_URL (trừ localhost).
 * Truyền `env` để test.
 */
export function configuredRootDomain(
  // Phải viết đúng dạng `process.env.NEXT_PUBLIC_X` thì Next mới nhúng giá trị vào bundle trình duyệt; truyền cả `process.env` làm mặc định
  // thì ở trình duyệt nó là `{}` và hàm này luôn trả null (link ô ứng dụng rơi về đường dẫn tương đối).
  env: Record<string, string | undefined> = { NEXT_PUBLIC_ROOT_DOMAIN: process.env.NEXT_PUBLIC_ROOT_DOMAIN, NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL },
): string | null {
  const explicit = env.NEXT_PUBLIC_ROOT_DOMAIN?.trim();
  if (explicit) return cleanHost(explicit);
  const site = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!site) return null;
  try {
    const h = new URL(site).hostname.toLowerCase();
    return h === "localhost" || /^[\d.]+$/.test(h) ? null : h;
  } catch {
    return null;
  }
}

/**
 * Vertical của một host. `forced` là biến môi trường VERTICAL cho kịch bản "mỗi subdomain một website" (cùng repo, nhiều lần
 * build): có thì luôn thắng host. Host gốc hoặc host lạ → null.
 */
export function verticalFromHost(host: string | null | undefined, root: string | null, forced?: string | null): VerticalId | null {
  if (isVerticalId(forced)) return forced;
  const h = cleanHost(host);
  const r = rootOf(h, root);
  if (!r || h === r) return null;
  const sub = h.slice(0, h.length - r.length - 1);
  return isVerticalId(sub) ? sub : null;
}

export interface Loc {
  protocol: string;
  hostname: string;
  /** Cổng, rỗng nếu mặc định. */
  port?: string;
}

/**
 * Đường dẫn tuyệt đối tới một trang của vertical (hoặc của host gốc khi `id` null), giữ nguyên giao thức và cổng đang dùng.
 * Host hiện tại không thuộc tên miền gốc (IP, bản xem trước...) thì trả null: người gọi dùng đường dẫn tương đối.
 */
export function appHref(id: VerticalId | null, path: string, loc: Loc, configuredRoot: string | null): string | null {
  const root = rootOf(loc.hostname, configuredRoot);
  if (!root) return null;
  const host = id ? `${id}.${root}` : root;
  const port = loc.port ? `:${loc.port}` : "";
  return `${loc.protocol.replace(/:?$/, ":")}//${host}${port}${path}`;
}

/** Thuộc tính cookie dùng chung mọi subdomain (".cerno.cloud"); null khi chạy ở localhost/host lạ (cookie riêng từng host). */
export function sharedCookieDomain(host: string | null | undefined, configuredRoot: string | null): string | null {
  const root = rootOf(cleanHost(host), configuredRoot);
  // Cookie `.localhost` bị nhiều trình duyệt từ chối; dev dùng cookie riêng từng host.
  return root && root !== "localhost" ? `.${root}` : null;
}
