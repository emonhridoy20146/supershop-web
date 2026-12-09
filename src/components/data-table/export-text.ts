/**
 * What an export says it did. An export stops at 10,000 rows; when the list holds more, it says
 * so rather than looking complete.
 */
export function exportedText(exported: number, total: number | undefined): string {
  const rows = `${exported.toLocaleString("en-US")} row${exported === 1 ? "" : "s"}`;
  if (total === undefined || total <= exported) return `Exported ${rows}`;
  return `Exported the first ${rows} of ${total.toLocaleString("en-US")}. Narrow the filters to export the rest.`;
}
