import { createBrowserClient } from "@supabase/ssr";
import { sharedCookieOptions } from "./cookie-options";

/** Supabase phía trình duyệt (dùng khoá anon; quyền do RLS quyết định). Cookie phiên dùng chung mọi subdomain. */
export function createClient() {
  const host = typeof window === "undefined" ? null : window.location.hostname;
  return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookieOptions: sharedCookieOptions(host),
  });
}
