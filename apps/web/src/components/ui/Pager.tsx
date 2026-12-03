"use client";

import { Children, useState, type ReactNode } from "react";
import styles from "./pager.module.css";

/** Số dòng mỗi trang mặc định của mọi danh sách dài trong app. */
export const PAGE_SIZE = 10;

/** Trạng thái phân trang cho một danh sách: tự kẹp về trang cuối khi danh sách ngắn lại, về trang 1 khi `resetKey` đổi (vd đổi bộ lọc). */
export function usePaged<T>(items: readonly T[], size = PAGE_SIZE, resetKey?: unknown) {
  const [state, setState] = useState({ page: 1, key: resetKey });
  const page = state.key === resetKey ? state.page : 1;
  const pages = Math.max(1, Math.ceil(items.length / size));
  const cur = Math.min(Math.max(1, page), pages);
  return {
    page: cur,
    pages,
    total: items.length,
    items: items.slice((cur - 1) * size, cur * size),
    setPage: (p: number) => setState({ page: p, key: resetKey }),
  };
}

/** Các số trang hiển thị: luôn có trang đầu, trang cuối và hai trang quanh trang hiện tại; null = dấu "…". */
export function pageNumbers(page: number, pages: number): (number | null)[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const set = new Set([1, pages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pages));
  if (page <= 3) [2, 3, 4].forEach((p) => set.add(p));
  if (page >= pages - 2) [pages - 3, pages - 2, pages - 1].forEach((p) => set.add(p));
  const sorted = [...set].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push(null);
    out.push(p);
  });
  return out;
}

/** Thanh chuyển trang. Không vẽ gì khi chỉ có một trang. */
export function Pager({ page, pages, onPage, note, className }: { page: number; pages: number; onPage: (p: number) => void; note?: ReactNode; className?: string }) {
  if (pages <= 1) return null;
  return (
    <div className={`${styles.pager} ${className ?? ""}`}>
      <span>
        {`Trang ${page} / ${pages}`}
        {note ? <> · {note}</> : null}
      </span>
      <span className={styles.buttons}>
        <button type="button" className={styles.btn} disabled={page <= 1} onClick={() => onPage(page - 1)}>Trước</button>
        {pageNumbers(page, pages).map((p, i) =>
          p === null ? (
            <span key={`gap${i}`} className={styles.gap}>…</span>
          ) : (
            <button key={p} type="button" className={`${styles.btn} ${p === page ? styles.on : ""}`} disabled={p === page} aria-current={p === page ? "page" : undefined} onClick={() => onPage(p)}>{p}</button>
          ),
        )}
        <button type="button" className={styles.btn} disabled={page >= pages} onClick={() => onPage(page + 1)}>Sau</button>
      </span>
    </div>
  );
}

/**
 * Các dòng `<tr>` của một bảng, chia trang. Đặt trong `<tbody>`; thanh chuyển trang nằm ở một dòng cuối bảng
 * nên dùng được cả trong server component (truyền sẵn các dòng đã vẽ).
 */
export function PagedRows({ children, colSpan, size = PAGE_SIZE, resetKey, note }: { children: ReactNode; colSpan: number; size?: number; resetKey?: string | number; note?: ReactNode }) {
  const rows = Children.toArray(children);
  const p = usePaged(rows, size, resetKey);
  return (
    <>
      {p.items}
      {p.pages > 1 && (
        <tr className={styles.row}>
          <td colSpan={colSpan}>
            <Pager page={p.page} pages={p.pages} onPage={p.setPage} note={note} />
          </td>
        </tr>
      )}
    </>
  );
}

/** Danh sách dạng thẻ (không phải bảng), chia trang; thanh chuyển trang nằm ngay dưới. */
export function PagedList({ children, size = PAGE_SIZE, resetKey, note }: { children: ReactNode; size?: number; resetKey?: string | number; note?: ReactNode }) {
  const rows = Children.toArray(children);
  const p = usePaged(rows, size, resetKey);
  return (
    <>
      {p.items}
      <Pager page={p.page} pages={p.pages} onPage={p.setPage} note={note} />
    </>
  );
}
