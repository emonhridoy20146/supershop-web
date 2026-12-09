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
  // The shop's membership levels (MKT-01): public, like the terms.
  "/membership",
  "/supplier/login",
  "/investor/login",
  "/b2b/sign-in",
  // The staff service worker caches it at install; it must load without a session.
  "/m/offline",
  // A card holder's own balance check (MKT-05); the card number is what they type.
  "/gift-card-balance",
  // Back from a gateway after paying credit dues (CRD-19, D-201); the random reference is the key.
  "/repay/result",
  // Back from bKash after an auto-debit agreement (CRD-20, D-202); the random reference is the key.
  "/repay/auto-debit",
]);
/** The storefront's own pages: signing in to them is the customer's SMS code (AUTH-04). */
export const CUSTOMER_PATHS = ["/my-account", "/checkout", "/orders"];

/**
 * Where a signed-out visitor signs in: shoppers, suppliers, investors and business buyers each
 * have their own.
 */
const SIGN_IN_FOR: readonly { readonly prefix: string; readonly signIn: string }[] = [
  ...CUSTOMER_PATHS.map((prefix) => ({ prefix, signIn: "/sign-in" })),
  { prefix: "/supplier", signIn: "/supplier/login" },
  { prefix: "/investor", signIn: "/investor/login" },
  { prefix: "/b2b", signIn: "/b2b/sign-in" },
];

export function signInFor(pathname: string): string {
  return (
    SIGN_IN_FOR.find(
      (entry) => pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`),
    )?.signIn ?? "/login"
  );
}
/**
 * Public by prefix (06 §3): receipt, receipt-capture and statement links (`/r/`, `/rc/`, `/st/`; the unguessable token is
 * the credential) and the storefront's category and product pages (`/c/`, `/p/`).
 */
const PUBLIC_PREFIXES = ["/r/", "/rc/", "/st/", "/c/", "/p/", "/f/", "/u/", "/pay/", "/track/"];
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
    // INT-16 (D-258): the handheld shell's bridge is visible to every frame; only our own frames.
    "frame-src 'self'",
    ...(isDevelopment ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const hasSession = request.cookies.has("sid");

  const isPublic =
    PUBLIC_PATHS.has(pathname) || PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  if (!hasSession && !isPublic) {
    const login = new URL(signInFor(pathname), request.url);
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
