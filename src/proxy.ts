import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { demoOnly, siteOrigin, supabaseConfig } from "@/lib/supabase/config";

export async function proxy(request: NextRequest) {
  if (demoOnly()) {
    if (request.method !== "GET" && request.method !== "HEAD")
      return new NextResponse(null, { status: 405 });
    if (!["/welcome", "/robots.txt", "/favicon.ico"].includes(request.nextUrl.pathname))
      return NextResponse.redirect(new URL("/welcome", request.url));
  }
  const config = supabaseConfig();
  const pending = new Map<string, { value: string; options: CookieOptions }>();
  const cacheHeaders: Record<string, string> = {};
  if (config) {
    const supabase = createServerClient(config.url, config.key, {
      cookieOptions: {
        sameSite: "lax",
        secure: siteOrigin()?.startsWith("https:") ?? false,
      },
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value, options }) => {
            request.cookies.set(name, value);
            pending.set(name, { value, options });
          });
          Object.assign(cacheHeaders, headers);
        },
      },
    });
    try {
      // Validates claims and refreshes an expired session before rendering.
      // Authorization is repeated with getUser() in the server data layer.
      await supabase.auth.getClaims();
    } catch {
      // Network failures must never grant access; the page/action guard fails closed.
    }
  }
  const response = NextResponse.next({ request });
  pending.forEach(({ value, options }, name) =>
    response.cookies.set(name, value, options),
  );
  Object.entries(cacheHeaders).forEach(([name, value]) =>
    response.headers.set(name, value),
  );
  response.headers.set(
    "Cache-Control",
    "private, no-cache, no-store, must-revalidate, max-age=0",
  );
  response.headers.set("Pragma", "no-cache");
  response.headers.set("Expires", "0");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|icon.svg|.*\\.(?:png|jpg|jpeg|gif|webp|svg)$).*)",
  ],
};
