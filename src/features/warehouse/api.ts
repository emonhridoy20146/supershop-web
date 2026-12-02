"use client";

import {
  generatedBinCode,
  type BinDto,
  type GenerateBinsBody,
  type PutawaySuggestionReason,
  type QualityResult,
} from "@supershop/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { inventoryKeys } from "@/features/inventory/api";
import { api } from "@/lib/api";

export const warehouseKeys = {
  all: ["warehouse"] as const,
  bins: (query: object) => ["warehouse", "bins", query] as const,
  bin: (id: string) => ["warehouse", "bin", id] as const,
  unbinned: (locationId: string) => ["warehouse", "unbinned", locationId] as const,
  putaway: (query: object) => ["warehouse", "putaway", query] as const,
  zones: (branchId: string) => ["warehouse", "zones", branchId] as const,
  quality: (query: object) => ["warehouse", "quality", query] as const,
  receiptQuality: (receiptId: string) => ["warehouse", "receipt-quality", receiptId] as const,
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
  accept: "Accepted",
  reject: "Rejected (to damaged)",
  quarantine: "Quarantined",
};
