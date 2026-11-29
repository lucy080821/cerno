import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { sharedCookieOptions } from "./cookie-options";

/** Supabase phía server, đọc phiên đăng nhập từ cookie. Dùng trong Server Component / Route Handler. */
export async function createClient() {
  const store = await cookies();
  const h = await headers();
  const shared = sharedCookieOptions(h.get("x-forwarded-host") ?? h.get("host"));
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookieOptions: shared,
    cookies: {
      getAll: () => store.getAll(),
      setAll(list) {
        try {
          for (const { name, value, options } of list) store.set(name, value, shared ? { ...options, ...shared } : options);
        } catch {
          // Gọi từ Server Component thì không ghi cookie được; middleware đã làm mới phiên.
        }
      },
    },
  });
}
