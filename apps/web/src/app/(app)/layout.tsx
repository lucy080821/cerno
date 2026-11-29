import type { ReactNode } from "react";
import { headers } from "next/headers";
import { isVerticalId } from "@/lib/verticals/registry";
import { ShellFrame } from "./ShellFrame";

/**
 * Khung chung của các trang sau đăng nhập (thanh trên, thanh bên, khung chat AI). Nó giữ nguyên khi chuyển trang: chỉ phần nội dung
 * ở giữa đổi và hiện màn hình chờ ngay ở loading.tsx. Việc kiểm tra đăng nhập nằm ở middleware và ở từng trang.
 * Màu nhấn theo subdomain (ecom/ad/social/digital): middleware gắn header `x-vertical`, ở đây đổi thành `data-vertical` (xem globals.css).
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const h = (await headers()).get("x-vertical");
  const v = isVerticalId(h) ? h : null;
  return (
    <div data-vertical={v ?? undefined} style={{ display: "contents" }}>
      <ShellFrame vertical={v}>{children}</ShellFrame>
    </div>
  );
}
