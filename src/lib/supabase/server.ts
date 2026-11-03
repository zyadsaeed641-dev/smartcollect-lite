import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { siteOrigin, supabaseConfig } from "./config";
import type { Database } from "./database";

// New client for each request. The proxy refreshes cookies before RSC rendering.
export async function createClient({ writable = false } = {}) {
  const config = supabaseConfig();
  if (!config) throw new Error("Authentication is temporarily unavailable.");
  const store = await cookies();
  return createServerClient<Database>(config.url, config.key, {
    global: {
      fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
    },
    cookieOptions: {
      sameSite: "lax",
      secure: siteOrigin()?.startsWith("https:") ?? false,
    },
    cookies: {
      getAll: () => store.getAll(),
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            store.set(name, value, options),
          );
        } catch (error) {
          if (writable) throw error;
          // RSCs cannot write cookies. src/proxy.ts handles refresh and headers;
          // Server Actions can write here and Next.js marks them uncacheable.
        }
      },
    },
  });
}
