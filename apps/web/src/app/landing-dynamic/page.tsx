import type { Metadata } from "next";
import Landing from "../page";

/**
 * Bản ĐỘNG của trang giới thiệu "/", chỉ dùng cho subdomain vertical (middleware rewrite "/" về đây). Trang "/" là trang tĩnh với
 * `s-maxage` 1 năm và Hostinger giữ nó ở CDN theo từng subdomain mà không tự xoá khi deploy; trang động thì Next gửi `no-store`.
 * Header Cache-Control của trang tĩnh không ghi đè được bằng middleware hay `headers()` trong next.config, nên phải là route riêng.
 */
export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: true } };

export default Landing;
