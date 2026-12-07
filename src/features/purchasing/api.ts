"use client";

import type { PurchaseOrderDto, VariantDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { inventoryKeys } from "@/features/inventory/api";
import { errorMessage } from "@/features/settings/common";
import { api } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { queryKeys } from "@/lib/query";

/** Purchasing documents are cached under "purchasing"; any write refreshes all of them. */
export const purchasingKeys = {
  all: ["purchasing"] as const,
  documents: (kind: string, query?: object) =>
    query ? (["purchasing", kind, query] as const) : (["purchasing", kind] as const),
  document: (kind: string, id: string) => ["purchasing", kind, "detail", id] as const,
};

/** One purchase order; `null` waits (nothing to load yet). */
export const usePurchaseOrder = (id: string | null) =>
  useQuery({
    queryKey: purchasingKeys.document("orders", id ?? "none"),
    queryFn: () => api.get<PurchaseOrderDto>(`/purchase-orders/${id ?? ""}`),
    enabled: id !== null,
  });

/**
 * Any purchasing write. Receipts and returns move stock and supplier balances, so inventory and
 * supplier caches are refreshed too.
 */
export function usePurchasingMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      method: "post" | "patch" | "put" | "delete";
      path: string;
      body?: unknown;
    }) => {
      if (input.method === "delete") return api.delete<unknown>(input.path);
      return api[input.method]<unknown>(input.path, input.body);
    },
    onSuccess: () =>
      Promise.all(
        [purchasingKeys.all, inventoryKeys.all, queryKeys.suppliers(), ["workflow"]].map(
          (queryKey) => queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

/** A variant with its packs, for choosing the unit a line is ordered in. */
export const useVariant = (variantId: string) =>
  useQuery({
    queryKey: ["products", "variant", variantId],
    queryFn: () => api.get<VariantDto>(`/variants/${variantId}`),
    staleTime: 60_000,
  });

/** Downloads a server-made file (a PDF) and reports a failure as a toast. */
export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  try {
    const { blob, fileName } = await api.download(path, fallbackName);
    saveBlob(fileName, blob);
  } catch (error) {
    toast.error(errorMessage(error));
  }
}
