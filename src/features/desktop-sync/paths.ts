/**
 * Where the desktop-counter and sync-review screens live (task 9.10). Apart from `model.ts` so
 * that other screens and the notification redirect link here without its schemas.
 */
export const DESKTOP_COUNTERS_PATH = "/settings/desktop-counters";
export const SYNC_REVIEW_PATH = "/sync-review";

export const syncFlagRoute = (id: string): string => `${SYNC_REVIEW_PATH}/${id}`;

/** The review queue for one counter's open flags (what the API's notifications also link to). */
export const counterFlagsHref = (terminalId: string): string =>
  `${SYNC_REVIEW_PATH}?terminalId=${encodeURIComponent(terminalId)}&status=open`;

/** The review queue's filters a link may carry (the API's notifications set two of them). */
const REVIEW_FILTERS = ["status", "kind", "branchId", "terminalId", "docType", "from", "to"];

/** `/pos/sync-flags?terminalId=…&status=open` → the same filters on the review queue. */
export function syncReviewRedirect(
  params: Readonly<Record<string, string | string[] | undefined>>,
): string {
  const query = new URLSearchParams();
  for (const key of REVIEW_FILTERS) {
    const value = params[key];
    const first = Array.isArray(value) ? value[0] : value;
    if (first) query.set(key, first);
  }
  const text = query.toString();
  return text ? `${SYNC_REVIEW_PATH}?${text}` : SYNC_REVIEW_PATH;
}
