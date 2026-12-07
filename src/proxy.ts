import { NextResponse, type NextRequest } from "next/server";

/**
 * Runs before every page (docs/02-architecture.md §5):
 * 1. A fresh CSP nonce per response: scripts run only with it (docs/06-security.md §5).
 * 2. Optimistic sign-in redirects on the presence of the session cookie. This is UX only; the
 *    API checks the session on every call and the app returns to sign-in on any 401.
 */
const PUBLIC_PATHS = new Set([
  "/",
  "/login",
  "/sign-in",
  "/cart",
  "/policies",
  "/supplier/login",
  // The staff service worker caches it at install; it must load without a session.
  "/m/offline",
  // A card holder's own balance check (MKT-05); the card number is what they type.
  "/gift-card-balance",
]);
/** The storefront's own pages: signing in to them is the customer's SMS code (AUTH-04). */
export const CUSTOMER_PATHS = ["/my-account", "/checkout", "/orders"];
/**
 * Public by prefix (06 §3): receipt and statement links (`/r/`, `/st/`; the unguessable token is
 * the credential) and the storefront's category and product pages (`/c/`, `/p/`).
 */
const PUBLIC_PREFIXES = ["/r/", "/st/", "/c/", "/p/", "/f/", "/u/", "/pay/", "/track/"];
const isDevelopment = process.env.NODE_ENV === "development";

function contentSecurityPolicy(nonce: string): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDevelopment ? " 'unsafe-eval'" : ""}`,
    // Components set inline style attributes (positioning, transitions); scripts stay strict.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    // The staff handheld app (D-024): its manifest and its service worker, same origin only.
    "manifest-src 'self'",
    "worker-src 'self'",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDevelopment ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const hasSession = request.cookies.has("sid");

  const isPublic =
    PUBLIC_PATHS.has(pathname) || PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  if (!hasSession && !isPublic) {
    const forCustomers = CUSTOMER_PATHS.some(
      (path) => pathname === path || pathname.startsWith(`${path}/`),
    );
    const forSuppliers = pathname === "/supplier" || pathname.startsWith("/supplier/");
    const login = new URL(
      forCustomers ? "/sign-in" : forSuppliers ? "/supplier/login" : "/login",
      request.url,
    );
    login.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(login);
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = contentSecurityPolicy(nonce);
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = {
  matcher: [
    {
      source:
        "/((?!api|_next/static|_next/image|favicon.ico|theme-init.js|manifest.webmanifest|sw-staff.js|icons/).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
