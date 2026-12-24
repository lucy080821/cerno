/** Tùy chỉnh bố cục Thư viện của từng người (lưu ở bảng library_prefs). Phần thuần, dùng cả API lẫn giao diện. */
export const LIBRARY_LAYOUTS = ["grid", "grid3", "grid5", "masonry", "mosaic", "list"] as const;
export type LibraryLayout = (typeof LIBRARY_LAYOUTS)[number];

export interface LibraryPrefs {
  layout: LibraryLayout;
  /** Hiện khối "Hoạt động gần đây" (3 ô ngang trên cùng) của thư viện video. */
  showTop: boolean;
  /** Video tự chọn cho [ô trái, ô giữa, ô phải]; "" = ô tự chọn theo hoạt động gần đây. */
  topIds: string[];
  /** Rê chuột vào video trong thư viện thì phát không tiếng (bật/tắt ở Cài đặt → Chung). */
  hoverPlay: boolean;
}

/** Số ô của khối "Hoạt động gần đây". */
export const TOP_SLOTS = 3;

export const DEFAULT_LIBRARY_PREFS: LibraryPrefs = { layout: "grid", showTop: true, topIds: [], hoverPlay: true };

/** Nhận dữ liệu thô (DB hoặc client), trả về cài đặt hợp lệ: giá trị lạ rơi về mặc định. */
export function parseLibraryPrefs(raw: unknown): LibraryPrefs {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const layout = LIBRARY_LAYOUTS.find((l) => l === r.layout) ?? DEFAULT_LIBRARY_PREFS.layout;
  const slots = Array.isArray(r.topIds) ? r.topIds.slice(0, TOP_SLOTS).map((x) => (typeof x === "string" && x.length <= 64 ? x : "")) : [];
  // Giữ vị trí ô (ô trái trống, ô giữa có video là ["", "id"]); video trùng ở ô sau bị bỏ.
  const ids = slots.map((x, i) => (x && slots.indexOf(x) === i ? x : ""));
  const topIds = ids.some(Boolean) ? ids : [];
  return { layout, showTop: r.showTop === false ? false : true, topIds, hoverPlay: r.hoverPlay !== false };
}

/** Mỗi ô trên cùng: video người dùng chọn (nếu còn trong thư viện), không thì video tự chọn chưa bị dùng. */
export function pickTop<T extends { id: string }>(chosen: string[], all: T[], auto: T[], count = TOP_SLOTS): { v: T; chosen: boolean }[] {
  const byId = new Map(all.map((v) => [v.id, v]));
  const slots: ({ v: T; chosen: boolean } | null)[] = Array.from({ length: count }, (_, i) => {
    const v = chosen[i] ? byId.get(chosen[i]) : undefined;
    return v ? { v, chosen: true } : null;
  });
  const used = new Set(slots.flatMap((x) => (x ? [x.v.id] : [])));
  const rest = auto.filter((v) => !used.has(v.id));
  return slots.map((x) => x ?? (rest.length ? { v: rest.shift() as T, chosen: false } : null)).filter((x): x is { v: T; chosen: boolean } => !!x);
}
