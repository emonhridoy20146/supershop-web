import type {
  PickListDto,
  WarehouseStaffDto,
  PickListStatus,
  ReplenishmentLineDto,
  ReplenishmentStatus,
  ShipmentDriverDto,
  ShipmentLineDto,
  ShipmentStatus,
  VehicleType,
} from "@supershop/shared";
import type { Status } from "@/components/status-badge";

/** Status words and badges for distribution documents (WMS-04…07). */
export const REPLENISHMENT_STATUS: Readonly<
  Record<ReplenishmentStatus, { status: Status; label: string }>
> = {
  draft: { status: "draft", label: "Draft" },
  requested: { status: "pending", label: "Waiting for the warehouse" },
  approved: { status: "approved", label: "Approved" },
  picking: { status: "pending", label: "Being picked" },
  dispatched: { status: "approved", label: "On the way" },
  received: { status: "completed", label: "Received" },
  rejected: { status: "rejected", label: "Rejected" },
  cancelled: { status: "cancelled", label: "Cancelled" },
};

export const PICK_LIST_STATUS: Readonly<Record<PickListStatus, { status: Status; label: string }>> =
  {
    open: { status: "draft", label: "To pick" },
    picking: { status: "pending", label: "Picking" },
    picked: { status: "approved", label: "Picked" },
    packed: { status: "completed", label: "Packed" },
    cancelled: { status: "cancelled", label: "Cancelled" },
  };

export const SHIPMENT_STATUS: Readonly<Record<ShipmentStatus, { status: Status; label: string }>> =
  {
    packed: { status: "pending", label: "Packed, waiting to leave" },
    dispatched: { status: "approved", label: "On the way" },
    received: { status: "completed", label: "Received" },
    received_with_discrepancy: { status: "rejected", label: "Received with discrepancy" },
  };

export const VEHICLE_TYPE_LABELS: Readonly<Record<VehicleType, string>> = {
  van: "Covered van",
  truck: "Truck",
  pickup: "Pickup",
  motorcycle: "Motorcycle",
  rickshaw_van: "Rickshaw van",
  other: "Other",
};

/**
 * WMS-04: what the warehouse offers by default when approving — what was asked, but no more than
 * it has free. Keyed by line id.
 */
export function approveDefaults(
  lines: readonly Pick<ReplenishmentLineDto, "id" | "requestedMilli" | "warehouseAvailableMilli">[],
): Record<string, number> {
  return Object.fromEntries(
    lines.map((line) => [
      line.id,
      Math.max(0, Math.min(line.requestedMilli, line.warehouseAvailableMilli)),
    ]),
  );
}

/** Problems of the approval quantities, keyed by line id. */
export function approveProblems(
  lines: readonly Pick<ReplenishmentLineDto, "id" | "warehouseAvailableMilli">[],
  approved: Readonly<Record<string, number | null>>,
): Record<string, string> {
  const problems: Record<string, string> = {};
  for (const line of lines) {
    const value = approved[line.id];
    if (value === null || value === undefined) problems[line.id] = "Enter a quantity (0 declines)";
    else if (value > line.warehouseAvailableMilli)
      problems[line.id] = "More than the warehouse has free";
  }
  return problems;
}

/** "3 of 5 lines · 12 of 20 units" for a pick list's progress. */
export function pickProgress(list: Pick<PickListDto, "lines" | "totalMilli" | "pickedMilli">): {
  linesDone: number;
  lineCount: number;
  shareBp: number;
} {
  const linesDone = list.lines.filter((line) => line.pickedMilli !== null).length;
  const shareBp =
    list.totalMilli > 0
      ? Math.min(10_000, Math.floor((list.pickedMilli * 10_000) / list.totalMilli))
      : 0;
  return { linesDone, lineCount: list.lines.length, shareBp };
}

/** Who drives: a staff user, or a hired driver with a phone. */
export function driverText(driver: ShipmentDriverDto | null): string {
  if (!driver) return "No driver yet";
  const name = driver.user?.name ?? driver.name ?? "Unnamed driver";
  return driver.phone ? `${name} (${driver.phone})` : name;
}

export interface ReceiveCount {
  receivedMilli: number | null;
  damagedMilli: number | null;
}

/**
 * WMS-07: the lines a count will record as discrepancies — received ≠ dispatched, or damaged.
 * Shown before the count is sent, so the receiver knows what becomes a claim.
 */
export function previewDiscrepancies(
  lines: readonly Pick<ShipmentLineDto, "itemId" | "dispatchedMilli">[],
  counts: Readonly<Record<string, ReceiveCount>>,
): { itemId: string; differenceMilli: number; damagedMilli: number }[] {
  return lines.flatMap((line) => {
    const count = counts[line.itemId];
    const received = count?.receivedMilli ?? 0;
    const damaged = count?.damagedMilli ?? 0;
    const expected = line.dispatchedMilli ?? 0;
    return received !== expected || damaged > 0
      ? [{ itemId: line.itemId, differenceMilli: received - expected, damagedMilli: damaged }]
      : [];
  });
}

/** Problems of a receiving count, keyed by item id. */
export function receiveProblems(
  lines: readonly Pick<ShipmentLineDto, "itemId" | "dispatchedMilli">[],
  counts: Readonly<Record<string, ReceiveCount>>,
): Record<string, string> {
  const problems: Record<string, string> = {};
  for (const line of lines) {
    const count = counts[line.itemId];
    if (!count || count.receivedMilli === null) problems[line.itemId] = "Enter what arrived";
    else if (count.receivedMilli > (line.dispatchedMilli ?? 0))
      problems[line.itemId] = "More than was sent";
    else if ((count.damagedMilli ?? 0) > count.receivedMilli)
      problems[line.itemId] = "Damaged units are part of what arrived";
  }
  return problems;
}

export type Allocation = {
  key: string;
  toBranchId: string;
  qty: Record<string, number | null>;
};

/** WMS-08: what a cross-dock sends, per branch and product; units over the receipt are refused. */
export function crossDockBody(
  receiptId: string,
  lines: readonly { variantId: string }[],
  allocations: readonly Allocation[],
) {
  return {
    goodsReceiptId: receiptId,
    allocations: allocations
      .filter((allocation) => allocation.toBranchId)
      .map((allocation) => ({
        toBranchId: allocation.toBranchId,
        lines: lines
          .map((line) => ({
            variantId: line.variantId,
            qtyMilli: allocation.qty[line.variantId] ?? 0,
          }))
          .filter((line) => line.qtyMilli > 0),
      }))
      .filter((allocation) => allocation.lines.length > 0),
  };
}

/** Units of each product the allocations send altogether. */
export function allocatedByVariant(allocations: readonly Allocation[]): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const allocation of allocations)
    for (const [variantId, value] of Object.entries(allocation.qty))
      totals[variantId] = (totals[variantId] ?? 0) + (value ?? 0);
  return totals;
}

/** "1500" → 1500; "" → null; anything else → undefined (a problem). */
export function capacityValue(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (!/^\d+$/.test(trimmed)) return undefined;
  const value = Number(trimmed);
  return value >= 1 && value <= 100_000 ? value : undefined;
}

/** "Rahim (2 open)" — a picker or driver with the work already on them. */
export function staffLabel(
  staff: Pick<WarehouseStaffDto, "name" | "openWork">,
  work: "pick lists" | "trips",
): string {
  return staff.openWork > 0 ? `${staff.name} (${staff.openWork} ${work} open)` : staff.name;
}
