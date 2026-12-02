/** Only same-site paths are followed after sign-in (no open redirects to other origins). */
export function safeNextPath(value: string | null | undefined, fallback = "/dashboard"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\"))
    return fallback;
  if (
    value.startsWith("/login") ||
    value.startsWith("/sign-in") ||
    value.startsWith("/change-password") ||
    value.startsWith("/supplier/login") ||
    value.startsWith("/supplier/change-password")
  )
    return fallback;
  return value;
}
