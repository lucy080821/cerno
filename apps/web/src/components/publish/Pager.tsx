"use client";

import p from "./pager.module.css";

/** Thanh phân trang dùng chung (Thư viện, Trạng thái và số liệu): ‹ 1 … 4 5 6 … 12 ›. `at` tính từ 0. */
export function Pager({ at, pages, onPage }: { at: number; pages: number; onPage: (page: number) => void }) {
  if (pages <= 1) return null;
  return (
    <nav className={p.pager} aria-label="Trang">
      <button onClick={() => onPage(at - 1)} disabled={at === 0} aria-label="Trang trước">‹</button>
      {Array.from({ length: pages }, (_, i) => i)
        .filter((i) => i === 0 || i === pages - 1 || Math.abs(i - at) <= 1)
        .map((i, k, arr) => (
          <span key={i} className={p.group}>
            {k > 0 && i - arr[k - 1]! > 1 && <span className={p.gap}>…</span>}
            <button aria-current={i === at ? "page" : undefined} onClick={() => onPage(i)}>{i + 1}</button>
          </span>
        ))}
      <button onClick={() => onPage(at + 1)} disabled={at >= pages - 1} aria-label="Trang sau">›</button>
    </nav>
  );
}
