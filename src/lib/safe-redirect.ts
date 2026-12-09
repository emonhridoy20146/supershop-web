/** Any sign-in or password screen: following one after signing in would loop back to it. */
const SIGN_IN_SCREENS = [
  "/login",
  "/sign-in",
  "/change-password",
  "/supplier/login",
  "/supplier/change-password",
  "/investor/login",
  "/b2b/sign-in",
  "/set-up-authenticator",
];

/** Tab, new line and the other control characters, which browsers strip from an address. */
const CONTROL_OR_BACKSLASH = /[\u0000-\u001f\u007f\\]/;

/** A fixed origin to resolve against: only the path, query and hash of the answer are used. */
const SITE = "https://site.invalid";

/**
 * Only same-site paths are followed after sign-in (no open redirects, 06 §13). The value is
 * resolved the way a browser would, so tricks it strips or rewrites (a tab or new line inside
 * `//`, a backslash) are judged on the address the browser would actually open.
 */
export function safeNextPath(value: string | null | undefined, fallback = "/dashboard"): string {
  if (!value || !value.startsWith("/")) return fallback;
  // Control characters and backslashes have no place in a path the app builds itself.
  if (CONTROL_OR_BACKSLASH.test(value)) return fallback;
  let url: URL;
  try {
    url = new URL(value, SITE);
  } catch {
    return fallback;
  }
  if (url.origin !== SITE) return fallback;
  const path = `${url.pathname}${url.search}${url.hash}`;
  if (path.startsWith("//")) return fallback;
  const onSignIn = SIGN_IN_SCREENS.some(
    (screen) => url.pathname === screen || url.pathname.startsWith(`${screen}/`),
  );
  return onSignIn ? fallback : path;
}
