import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

/**
 * Runs only for /archive routes (see matcher). Two jobs:
 *  1. Keep the Supabase session fresh (token refresh writes cookies here, since
 *     Server Components cannot).
 *  2. Mark every archive response private, uncacheable and unindexable, and
 *     send visitors without a valid session straight to the login page.
 *
 * This is a convenience layer, not the gate: every page, query and action checks
 * the session and the allowlist again on the server, and RLS checks it in Postgres.
 */
const COOKIE = { path: "/archive", httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production" };
const WEEK = 60 * 60 * 24 * 7;

function harden(res: NextResponse) {
  res.headers.set("Cache-Control", "private, no-store, max-age=0, must-revalidate");
  res.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive, nosnippet, noimageindex");
  res.headers.set("Referrer-Policy", "no-referrer");
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("X-Content-Type-Options", "nosniff");
  return res;
}

export async function proxy(request: NextRequest) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  const isLogin = request.nextUrl.pathname.startsWith("/archive/login");
  let response = NextResponse.next({ request });
  if (!url || !key) return harden(response);

  const supabase = createServerClient(url, key, {
    cookieOptions: { ...COOKIE, maxAge: WEEK },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list, headers) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list)
          response.cookies.set(name, value, { ...options, ...COOKIE, maxAge: options.maxAge === 0 ? 0 : WEEK });
        for (const [k, v] of Object.entries(headers ?? {})) response.headers.set(k, v);
      },
    },
  });

  // Verifies the token signature (or asks Auth) and refreshes it when needed.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);

  if (!signedIn && !isLogin) {
    const to = request.nextUrl.clone();
    to.pathname = "/archive/login";
    to.search = "";
    const redirect = NextResponse.redirect(to, 307);
    for (const c of response.cookies.getAll()) redirect.cookies.set(c);
    return harden(redirect);
  }
  return harden(response);
}

export const config = {
  matcher: ["/archive", "/archive/:path*"],
};
