import type { EslLabelContent, EslLabelStatus, EslRefreshResultDto } from "@supershop/shared";
import type { Tone } from "./planogram-model";

/**
 * INT-06 (D-186): electronic shelf labels. The API keeps a change feed per branch that the ESL
 * system reads; this screen shows what each label should say and whether it got there.
 */

export const LABEL_STATUS_TONES: Readonly<Record<EslLabelStatus, Tone>> = {
  pending: "warning",
  shown: "success",
  failed: "destructive",
};

/** "Aisle 3 · A-03 bay 2, shelf 1, position 4", or null when the item has no slot. */
export function labelLocationText(location: EslLabelContent["location"]): string | null {
  if (!location) return null;
  const place = `${location.fixtureCode} bay ${location.bay}, shelf ${location.shelf}, position ${location.position}`;
  return location.aisle ? `Aisle ${location.aisle} · ${place}` : place;
}

/** The label shows a struck-through regular price when the till charges less. */
export const onOffer = (label: Pick<EslLabelContent, "pricePaisa" | "regularPricePaisa">) =>
  label.pricePaisa < label.regularPricePaisa;

/** "12 labels to send: 3 new, 8 changed, 1 removed", or that nothing changed. */
export function refreshText(result: Pick<EslRefreshResultDto, "added" | "changed" | "removed">) {
  const total = result.added + result.changed + result.removed;
  if (total === 0) return "Every label is already up to date";
  const parts = [
    result.added ? `${result.added} new` : "",
    result.changed ? `${result.changed} changed` : "",
    result.removed ? `${result.removed} removed` : "",
  ].filter(Boolean);
  return `${total} label${total === 1 ? "" : "s"} to send: ${parts.join(", ")}`;
}

/** The JSON export is the API's answer, saved as a file. */
export const jsonExportName = (branchCode: string, date: string) =>
  `shelf-labels-${branchCode}-${date}.json`;
