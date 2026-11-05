import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";

/**
 * Request header that marks a request as coming through the secret store prefix. Its value is the
 * prefix itself, so a browser that forges it on a path this middleware skips (say /x.png) still gets
 * a 404 unless it already knows the secret, in which case it could just visit the store anyway.
 */
const STORE_HEADER = "x-sb-store";

/**
 * Two jobs:
 *  1. The hidden retail store. Its pages live at /store-internal in the code, but are only reachable
 *     through the secret prefix in RETAIL_PATH. This middleware doesn't rewrite anything itself: it
 *     tags the request with x-sb-store, and a header-conditional rewrite in next.config.ts maps
 *     /<prefix>/… onto /store-internal/…. The store layout 404s any request whose tag isn't the secret, so
 *     a direct hit on /store-internal (or a forged header) gets the normal not-found page.
 *
 *     Why not NextResponse.rewrite? On Lightsail, Next compares the rewrite URL's origin with the one
 *     it was started on (127.0.0.1 vs localhost). They differ, so it treated our own page as an
 *     external site and tried to proxy to https://localhost:3000, which fails (EPROTO).
 *     A config rewrite is resolved inside the router, with no origin to compare.
 *
 *  2. Refresh Supabase auth cookies for signed-in visitors (anonymous visitors skip this entirely).
 */
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const secret = (process.env.RETAIL_PATH ?? "").replace(/^\/+|\/+$/g, "");
  const isStore = secret.length >= 12 && (pathname === `/${secret}` || pathname.startsWith(`/${secret}/`));

  // Rebuilt on every call so cookie updates from the Supabase refresh below are carried along.
  const make = () => {
    const headers = new Headers(request.headers);
    headers.delete(STORE_HEADER); // never trust one sent by the browser
    if (isStore) headers.set(STORE_HEADER, secret);
    return NextResponse.next({ request: { headers } });
  };
  let response = make();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const hasSession = request.cookies.getAll().some((c) => c.name.startsWith("sb-") && c.name.includes("-auth-token"));
  if (url && key && hasSession) {
    const supabase = createServerClient(url, key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list: { name: string; value: string; options: CookieOptions }[]) => {
          for (const { name, value } of list) request.cookies.set(name, value);
          response = make();
          for (const { name, value, options } of list) response.cookies.set(name, value, options);
        },
      },
    });
    await supabase.auth.getUser();
  }

  if (isStore || pathname.startsWith("/store-internal") || pathname.startsWith("/admin") || pathname.startsWith("/account")) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    response.headers.set("Cache-Control", "private, no-store");
  }
  return response;
}

export const config = {
  runtime: "nodejs",
  // api/photos is skipped on purpose: passing a multipart upload through Node middleware leaves its body
  // "disturbed", and the route then can't read it. Uploads need neither the store tag nor the
  // auth-cookie refresh (they're authorised by the secret quote/tracking link).
  matcher: ["/((?!_next/static|_next/image|api/photos|favicon.ico|icon|apple-touch-icon|og-image|manifest|robots.txt|sitemap.xml|.*\\.(?:png|svg|ico|jpg|webp)$).*)"],
};
