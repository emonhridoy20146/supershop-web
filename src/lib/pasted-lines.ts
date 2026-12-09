// Kept out of lib/format, which nearly every route loads (05 §11 budgets).
/**
 * What a paste added to a form's lines, said beside them: "2 parcels added", "1 line added; row
 * 1 skipped", "3 lines added; rows 1, 4 skipped". `noun` is the singular and plural.
 */
export function pastedLinesText(
  added: number,
  skipped: readonly number[],
  noun: { readonly one: string; readonly other: string },
): string {
  const lines = `${added} ${added === 1 ? noun.one : noun.other} added`;
  if (skipped.length === 0) return lines;
  return `${lines}; ${skipped.length === 1 ? "row" : "rows"} ${skipped.join(", ")} skipped`;
}
