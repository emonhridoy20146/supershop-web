import { cookies } from "next/headers";
import { parseErrorBody } from "./api";

const API_URL = process.env.API_URL ?? "http://localhost:4000";

/**
 * Server Components call the API directly (not through the /api rewrite), forwarding the
 * caller's session cookie (docs/02-architecture.md §5). Only reads belong here; the browser
 * sends mutations so the API's CSRF Origin check applies. Reading cookies makes the caller
 * request-time: render it inside <Suspense> (Cache Components).
 */
export async function serverApi<T>(path: string): Promise<T> {
  const session = (await cookies()).get("sid")?.value;
  const response = await fetch(`${API_URL}/api/v1${path}`, {
    headers: {
      Accept: "application/json",
      "X-Client": "web-server",
      ...(session ? { Cookie: `sid=${session}` } : {}),
    },
    cache: "no-store",
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) throw parseErrorBody(response.status, payload);
  return (payload as { data: T }).data;
}
