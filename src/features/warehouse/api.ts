"use client";

import {
  formatQty,
  generatedBinCode,
  milliQty,
  type BatchRefDto,
  type BinDto,
  type GenerateBinsBody,
  type LineVariantDto,
  type PutawayTaskDto,
  type QualityCheckDto,
  type PutawaySuggestionReason,
  type QualityResult,
  type UnbinnedStockLineDto,
  type WarehouseStaffDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Status } from "@/components/status-badge";
import { inventoryKeys } from "@/features/inventory/api";
import { itemName } from "@/features/inventory/stock-list";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";

export const warehouseKeys = {
  all: ["warehouse"] as const,
  bins: (query: object) => ["warehouse", "bins", query] as const,
  bin: (id: string) => ["warehouse", "bin", id] as const,
  unbinned: (locationId: string) => ["warehouse", "unbinned", locationId] as const,
  putaway: (query: object) => ["warehouse", "putaway", query] as const,
  zones: (branchId: string) => ["warehouse", "zones", branchId] as const,
  quality: (query: object) => ["warehouse", "quality", query] as const,
  receiptQuality: (receiptId: string) => ["warehouse", "receipt-quality", receiptId] as const,
  replenishments: (query: object) => ["warehouse", "replenishments", query] as const,
  replenishment: (id: string) => ["warehouse", "replenishment", id] as const,
  pickLists: (query: object) => ["warehouse", "pick-lists", query] as const,
  pickList: (id: string) => ["warehouse", "pick-list", id] as const,
  vehicles: (query: object) => ["warehouse", "vehicles", query] as const,
  shipments: (query: object) => ["warehouse", "shipments", query] as const,
  shipment: (id: string) => ["warehouse", "shipment", id] as const,
};

/** Every warehouse write: bins and put-away change what the stock screens show too. */
export function useWarehouseMutation<T = unknown>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "patch" | "put"; path: string; body?: unknown }) =>
      api[input.method]<T>(input.path, input.body),
    onSuccess: () =>
      Promise.all(
        [warehouseKeys.all, inventoryKeys.all, ["audit"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

/** "Aisle 01 · Rack 02 · Shelf 3" — where a bin is inside its zone. */
export function binPlace(bin: Pick<BinDto, "zone" | "aisle" | "rack" | "shelf">): string {
  return [
    `Zone ${bin.zone}`,
    bin.aisle ? `Aisle ${bin.aisle}` : null,
    bin.rack ? `Rack ${bin.rack}` : null,
    bin.shelf ? `Shelf ${bin.shelf}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** How full a bin is, as a share of its capacity; null when the bin is not limited. */
export function binFillBp(bin: Pick<BinDto, "capacityMilli" | "usedMilli">): number | null {
  if (!bin.capacityMilli) return null;
  return Math.min(10_000, Math.floor((bin.usedMilli * 10_000) / bin.capacityMilli));
}

type Range = { from: number; to: number };

/** WMS-02: how many bins a layout makes, and its first and last codes, before it is sent. */
export function layoutPreview(body: {
  zone: string;
  aisles: Range;
  racks: Range;
  shelves: Range;
}): { count: number; first: string; last: string } | null {
  const spans = [body.aisles, body.racks, body.shelves].map((range) => range.to - range.from + 1);
  if (!body.zone || spans.some((span) => !Number.isInteger(span) || span < 1)) return null;
  const count = spans.reduce((product, span) => product * span, 1);
  return {
    count,
    first: generatedBinCode(body.zone, body.aisles.from, body.racks.from, body.shelves.from),
    last: generatedBinCode(body.zone, body.aisles.to, body.racks.to, body.shelves.to),
  };
}

/** The layout form's numbers as the API takes them; null while one is missing or not a number. */
export function layoutBody(input: {
  locationId: string;
  zone: string;
  aisles: [string, string];
  racks: [string, string];
  shelves: [string, string];
  capacityMilli: number | null;
  isPickable: boolean;
}): GenerateBinsBody | null {
  const range = ([from, to]: [string, string]) => {
    const a = Number(from);
    const b = Number(to);
    return Number.isInteger(a) && Number.isInteger(b) && a >= 1 && b <= 99
      ? { from: a, to: b }
      : null;
  };
  const aisles = range(input.aisles);
  const racks = range(input.racks);
  const shelves = range(input.shelves);
  if (!input.locationId || !input.zone.trim() || !aisles || !racks || !shelves) return null;
  return {
    locationId: input.locationId,
    zone: input.zone.trim().toUpperCase(),
    aisles,
    racks,
    shelves,
    capacityMilli: input.capacityMilli,
    isPickable: input.isPickable,
  };
}

export const SUGGESTION_LABELS: Readonly<Record<PutawaySuggestionReason, string>> = {
  same_product: "already holds this product",
  category_zone: "in this category's zone",
  empty_bin: "an empty bin with room",
};

export const QUALITY_RESULT_LABELS: Readonly<Record<QualityResult, string>> = {
  accept: "Accept",
  reject: "Reject (to damaged goods)",
  quarantine: "Quarantine",
};

/** What one stock line is: product, batch and expiry. */
export function stockLineText(line: {
  variant: LineVariantDto;
  batch: BatchRefDto | null;
}): string {
  const batch = line.batch
    ? ` · batch ${line.batch.batchNo ?? "—"}${line.batch.expiryDate ? `, exp ${formatDate(line.batch.expiryDate)}` : ""}`
    : "";
  return `${itemName(line.variant)}${batch}`;
}

/** WMS-03: where a put-away task's goods came from. */
export function putawaySource(task: Pick<PutawayTaskDto, "goodsReceipt" | "refType">): string {
  if (task.goodsReceipt)
    return `Receipt ${task.goodsReceipt.number ?? "(draft)"}, line ${task.goodsReceipt.lineNo}`;
  if (task.refType === "quality_release") return "Released from quarantine";
  if (task.refType === "manual") return "Found at the dock";
  return "Left over from an earlier put-away";
}

/** "A-01-02-3, already holds this product (room for 40)" */
export function suggestionText(task: Pick<PutawayTaskDto, "suggestedBin" | "suggestionReason">) {
  const bin = task.suggestedBin;
  if (!bin) return null;
  const reason = task.suggestionReason ? `, ${SUGGESTION_LABELS[task.suggestionReason]}` : "";
  const room = bin.freeMilli === null ? "" : ` (room for ${formatQty(milliQty(bin.freeMilli))})`;
  return `${bin.code}${reason}${room}`;
}

type ZoneRuleInput = { categoryId: string; zone: string };

/** Rows of the zone form whose category and zone are filled in, as the API takes them. */
export function zoneRulesBody(rows: readonly ZoneRuleInput[]) {
  return {
    rules: rows
      .filter((row) => row.categoryId && row.zone.trim())
      .map((row) => ({ categoryId: row.categoryId, zone: row.zone.trim().toUpperCase() })),
  };
}

/** Problems of the zone form by row index: a bad zone code, or a category given twice. */
export function zoneRuleProblems(rows: readonly ZoneRuleInput[]): Record<number, string> {
  const problems: Record<number, string> = {};
  const seen = new Set<string>();
  rows.forEach((row, index) => {
    const zone = row.zone.trim();
    if (!row.categoryId && !zone) return;
    if (!row.categoryId) problems[index] = "Choose the category";
    else if (seen.has(row.categoryId)) problems[index] = "This category already has a zone";
    else if (!/^[A-Za-z0-9]{1,6}$/.test(zone)) problems[index] = "Zone: 1–6 letters or digits";
    seen.add(row.categoryId);
  });
  return problems;
}

/** WMS-09: a check's state as a badge: accepted, rejected, in quarantine or released. */
export function qualityStatus(
  check: Pick<QualityCheckDto, "result" | "releasedAt" | "releasedTo">,
): { status: Status; label: string } {
  if (check.result === "accept") return { status: "completed", label: "Accepted" };
  if (check.result === "reject") return { status: "rejected", label: "Rejected" };
  if (!check.releasedAt) return { status: "locked", label: "In quarantine" };
  return check.releasedTo === "damaged"
    ? { status: "rejected", label: "Released to damaged" }
    : { status: "approved", label: "Released to stock" };
}

/** Where a check's units go, said before it is recorded. */
export const QUALITY_RESULT_EFFECTS: Readonly<Record<QualityResult, string>> = {
  accept: "Only recorded: the units stay where they were received.",
  reject: "The units move to the damaged-goods location; their put-away shrinks.",
  quarantine:
    "The units move to the quarantine location until someone releases them to stock or damaged.",
};

/** WMS-03: dock units no open put-away task has promised yet — all a manual task may take. */
export function untaskedMilli(line: Pick<UnbinnedStockLineDto, "unbinnedMilli" | "openTaskMilli">) {
  return Math.max(0, line.unbinnedMilli - (line.openTaskMilli ?? 0));
}

/** WMS-05/06: the branch's pickers or drivers, for supervisors without the user list. */
export function useWarehouseStaff(kind: "pickers" | "drivers", branchId: string, enabled = true) {
  return useQuery({
    queryKey: [...warehouseKeys.all, "staff", kind, branchId],
    queryFn: () =>
      api.get<WarehouseStaffDto[]>(
        kind === "pickers" ? "/pick-lists/pickers" : "/shipments/drivers",
        { query: { branchId } },
      ),
    enabled,
    staleTime: 60_000,
  });
}
