import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/seo";

/**
 * Cho bot lập chỉ mục các trang công khai; chặn khu vực cần đăng nhập, API và các trang xem/nhúng dashboard
 * (link xem và mã nhúng mang tính riêng tư, không nên xuất hiện trên công cụ tìm kiếm).
 */
export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/auth/", "/editor/", "/dashboards", "/account", "/d/", "/view/", "/review/", "/embed/", "/login", "/unsubscribe", "/template-preview", "/orders", "/products", "/profit", "/returns", "/todos", "/overview", "/sources", "/costs", "/ai", "/alerts", "/reports", "/templates", "/sharing", "/insights", "/publish", "/edit", "/settings"],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
