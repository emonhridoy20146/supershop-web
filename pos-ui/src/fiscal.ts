import type { FiscalStampDto } from "@supershop/shared";

/**
 * VAT-18 (D-187): the fiscal lines printed on a receipt, on paper and on the thermal printer.
 * A signed receipt prints its approval code and device; one not signed yet says so; a branch
 * without a fiscal device prints nothing.
 */
export function fiscalLines(stamp: FiscalStampDto | null | undefined): string[] {
  if (!stamp) return [];
  if (stamp.status === "signed")
    return [
      `Fiscal code ${stamp.approvalCode ?? "—"}`,
      ...(stamp.deviceRef ? [`Device ${stamp.deviceRef}`] : []),
    ];
  return ["Fiscal receipt pending"];
}
