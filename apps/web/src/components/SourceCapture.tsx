"use client";

import { useEffect } from "react";
import { SOURCE_COOKIE, describeSource } from "@/lib/auth/source";
import { sharedCookieOptions } from "@/lib/supabase/cookie-options";
import { configuredRootDomain } from "@/lib/verticals/registry";

/** Ghi nguồn truy cập của lần mở đầu tiên (xem lib/auth/source.ts). Trang nhúng nằm trên website của khách nên bỏ qua. */
export function SourceCapture() {
  useEffect(() => {
    const { pathname, search, hostname, protocol } = window.location;
    if (pathname.startsWith("/embed/") || document.cookie.includes(`${SOURCE_COOKIE}=`)) return;
    const domain = sharedCookieOptions(hostname)?.domain;
    const value = encodeURIComponent(describeSource(search, document.referrer, hostname, configuredRootDomain()));
    document.cookie = `${SOURCE_COOKIE}=${value}; path=/; samesite=lax${domain ? `; domain=${domain}` : ""}${protocol === "https:" ? "; secure" : ""}`;
  }, []);
  return null;
}
