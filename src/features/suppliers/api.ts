"use client";

import type {
  CatalogSearchResultDto,
  SupplierDto,
  SupplierLedgerDto,
  SupplierProductDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { api, type Query } from "@/lib/api";
import { queryKeys } from "@/lib/query";

function useInvalidate() {
  const queryClient = useQueryClient();
  return (...keys: QueryKey[]) =>
    Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
}

export const useSupplier = (id: string, enabled = true) =>
  useQuery({
    queryKey: queryKeys.supplier(id),
    queryFn: () => api.get<SupplierDto>(`/suppliers/${id}`),
    enabled,
  });

/** Create, edit and (de)activate a supplier; payout accounts are part of the supplier. */
export function useSupplierMutation() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: {
      id: string;
      create?: Record<string, unknown>;
      update?: Record<string, unknown>;
      action?: "deactivate" | "activate";
      reason?: string;
    }) => {
      if (input.create) return api.post<SupplierDto>("/suppliers", input.create);
      if (input.update) return api.patch<SupplierDto>(`/suppliers/${input.id}`, input.update);
      return api.post<SupplierDto>(
        `/suppliers/${input.id}/${input.action ?? "activate"}`,
        input.action === "deactivate" ? { reason: input.reason } : undefined,
      );
    },
    onSuccess: () => invalidate(queryKeys.suppliers()),
  });
}

export function useSupplierAccountMutation(supplierId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: {
      accountId?: string;
      add?: Record<string, unknown>;
      update?: Record<string, unknown>;
      deactivate?: boolean;
    }) => {
      const base = `/suppliers/${supplierId}/accounts`;
      if (input.add) return api.post<SupplierDto>(base, input.add);
      if (input.deactivate) return api.post<SupplierDto>(`${base}/${input.accountId}/deactivate`);
      return api.patch<SupplierDto>(`${base}/${input.accountId}`, input.update);
    },
    onSuccess: () => invalidate(queryKeys.suppliers()),
  });
}

export const useSupplierProducts = (id: string, query: Query, enabled = true) =>
  useQuery({
    queryKey: queryKeys.supplierProducts(id, query),
    queryFn: () => api.list<SupplierProductDto>(`/suppliers/${id}/products`, { query }),
    placeholderData: (previous) => previous,
    enabled,
  });

export function useSupplierProductMutation(supplierId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { variantId: string; put?: Record<string, unknown> }) =>
      input.put
        ? api.put<SupplierProductDto>(
            `/suppliers/${supplierId}/products/${input.variantId}`,
            input.put,
          )
        : api.delete<unknown>(`/suppliers/${supplierId}/products/${input.variantId}`),
    onSuccess: () => invalidate(queryKeys.supplierProducts(supplierId)),
  });
}

export const useSupplierLedger = (id: string, query: Query, enabled: boolean) =>
  useQuery({
    queryKey: queryKeys.supplierLedger(id, query),
    queryFn: () => api.getPage<SupplierLedgerDto>(`/suppliers/${id}/ledger`, { query }),
    placeholderData: (previous) => previous,
    enabled,
  });

/** SKU lookup by name, SKU or barcode (CAT-14) for pickers. */
export async function searchCatalog(q: string): Promise<readonly CatalogSearchResultDto[]> {
  if (q.length < 2) return [];
  return api.get<CatalogSearchResultDto[]>("/catalog/search", { query: { q } });
}
