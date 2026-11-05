import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";

/**
 * Two jobs:
 *  1. The hidden retail store. It lives at /store-internal in the code, but is only reachable through
 *     the secret prefix in RETAIL_PATH. Direct hits on /store-internal get the normal 404 page, and
 *     store responses carry X-Robots-Tag so nothing indexes them even if a link leaks.
 *  2. Refresh Supabase auth cookies for signed-in visitors (anonymous visitors skip this entirely).
 */
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const secret = (process.env.RETAIL_PATH ?? "").replace(/^\/+|\/+$/g, "");
  let rewrite: URL | null = null;
  let isStore = false;

  if (pathname === "/store-internal" || pathname.startsWith("/store-internal/")) {
    return NextResponse.rewrite(new URL("/__not-found", request.url));
  }
  if (secret.length >= 12 && (pathname === `/${secret}` || pathname.startsWith(`/${secret}/`))) {
    const target = request.nextUrl.clone();
    target.pathname = "/store-internal" + pathname.slice(secret.length + 1);
    rewrite = target;
    isStore = true;
  }

  const make = () => (rewrite ? NextResponse.rewrite(rewrite, { request }) : NextResponse.next({ request }));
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

  if (isStore || pathname.startsWith("/admin") || pathname.startsWith("/account")) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    response.headers.set("Cache-Control", "private, no-store");
  }
  return response;
}

export const config = {
  runtime: "nodejs",
  // api/photos is skipped on purpose: passing a multipart upload through Node middleware leaves its body
  // "disturbed", and the route then can't read it. Uploads need neither the store rewrite nor the
  // auth-cookie refresh (they're authorised by the secret quote/tracking link).
  matcher: ["/((?!_next/static|_next/image|api/photos|favicon.ico|icon|apple-touch-icon|og-image|manifest|robots.txt|sitemap.xml|.*\\.(?:png|svg|ico|jpg|webp)$).*)"],
};
