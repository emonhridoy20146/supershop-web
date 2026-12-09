/** Bin labels are printed at most this many at a time (one request to the API). */
export const MAX_BIN_LABELS = 500;

/** What the print dialog says once labels are ready, and what it left out. */
export function binLabelsText(ready: number, matched: number): string {
  const count = `${ready.toLocaleString("en-US")} label${ready === 1 ? "" : "s"} ready.`;
  if (matched <= ready) return count;
  return `${count} The filters match ${matched.toLocaleString("en-US")} bins; these are the first ${ready.toLocaleString("en-US")}. Narrow the filters to print the rest.`;
}
