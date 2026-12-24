import { type NextRequest, NextResponse } from "next/server";
import { getConfig } from "@/lib/server/config";
import { AUTH_COOKIE } from "@/lib/server/cookies";

/**
 * Which page a visitor may open, and the Content-Security-Policy of every page and API answer
 * (the other headers are in next.config.ts, on every file too).
 *
 *  - The demo is always open: it holds nothing of the owner's.
 *  - Before setup is finished every page leads to /setup.
 *  - After it, a browser without a session cookie is led to /signin.
 *
 * Only the presence of the cookie is looked at, so that a page never waits on the network; the
 * pages hold no data, and the data is guarded by its own checks.
 */
export function proxy(req: NextRequest) {
  // The API may be called from any origin by a client that sends its own token. `*` and no
  // credentials: a browser on another origin can never make it send a cookie.
  if (req.nextUrl.pathname.startsWith("/api/v1/")) {
    const res = req.method === "OPTIONS" ? new NextResponse(null, { status: 204 }) : route(req);
    res.headers.set("Access-Control-Allow-Origin", "*");
    res.headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    res.headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type, Range");
    res.headers.set("Access-Control-Expose-Headers", "Content-Range, Retry-After");
    res.headers.set("Access-Control-Max-Age", "600");
    return withPolicy(res);
  }
  return withPolicy(route(req));
}

function route(req: NextRequest): NextResponse {
  const { pathname } = req.nextUrl;
  if (pathname === "/demo" || pathname.startsWith("/api/") || pathname.startsWith("/art/"))
    return NextResponse.next();
  const to = (path: string) => {
    const url = req.nextUrl.clone();
    url.pathname = path;
    url.search = "";
    return NextResponse.redirect(url);
  };
  const setup = pathname === "/setup";
  if (!configured()) return setup ? NextResponse.next() : to("/setup");
  const signedIn = req.cookies.has(AUTH_COOKIE);
  // Setup's last pages (what do you like, filling the library) are the owner's, signed in.
  if (setup) return signedIn ? NextResponse.next() : to("/signin");
  if (pathname === "/signin") return signedIn ? to("/") : NextResponse.next();
  return signedIn ? NextResponse.next() : to("/signin");
}

function configured(): boolean {
  try {
    return getConfig().configured;
  } catch {
    // A configuration that cannot be read is explained by the setup page.
    return false;
  }
}

/**
 * Nothing loads from anywhere but this server, and the page talks to nothing but this server
 * and the owner's Supabase. Scripts and styles in the page itself are allowed: Next starts a
 * page with inline scripts, and naming each one would mean no page could be kept for offline.
 */
function withPolicy(res: NextResponse): NextResponse {
  let supabase = "";
  try {
    const url = getConfig().supabaseUrl;
    if (url) supabase = ` ${new URL(url).origin.replace(/^http/, "ws")}`;
  } catch {
    // No Supabase to name.
  }
  const dev = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
  res.headers.set(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline'${dev}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "media-src 'self' blob:",
      "font-src 'self'",
      `connect-src 'self'${supabase}`,
      "worker-src 'self' blob:",
      "manifest-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; "),
  );
  return res;
}

export const config = {
  // Pages and API routes; not Next's own files or anything with a file extension.
  matcher: ["/((?!_next/|.*\\..*).*)"],
};
