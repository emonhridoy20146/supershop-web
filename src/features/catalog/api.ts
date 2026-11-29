"use client";

import type {
  BrandDto,
  CategoryDto,
  ProductDto,
  UnitDto,
  VariantBranchDto,
  VariantDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { fetchAllPages } from "@/features/settings/api";
import { api } from "@/lib/api";
import { queryKeys } from "@/lib/query";

function useInvalidate() {
  const queryClient = useQueryClient();
  return (...keys: QueryKey[]) =>
    Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
}

// Masters: categories, brands, units share one shape of endpoints -------------------------------
export type MasterKind = "categories" | "brands" | "units";

export function useMasterMutation<T>(kind: MasterKind) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: {
      id: string;
      create?: Record<string, unknown>;
      update?: Record<string, unknown>;
      action?: "deactivate" | "activate";
      reason?: string;
    }) => {
      if (input.create) return api.post<T>(`/${kind}`, input.create);
      if (input.update) return api.patch<T>(`/${kind}/${input.id}`, input.update);
      return api.post<T>(
        `/${kind}/${input.id}/${input.action ?? "activate"}`,
        input.action === "deactivate" ? { reason: input.reason } : undefined,
      );
    },
    onSuccess: () => invalidate([kind], queryKeys.products()),
  });
}

/** Every category (pickers, filters and the tree), in the shop's own order. */
export function useAllCategories(status: "active" | "all" = "active") {
  return useQuery({
    queryKey: queryKeys.categories({ every: status }),
    queryFn: () => fetchAllPages<CategoryDto>("/categories", { status, sort: "sortOrder" }),
    staleTime: 60_000,
  });
}

export function useAllBrands(status: "active" | "all" = "active") {
  return useQuery({
    queryKey: queryKeys.brands({ every: status }),
    queryFn: () => fetchAllPages<BrandDto>("/brands", { status, sort: "name" }),
    staleTime: 60_000,
  });
}

export function useAllUnits(status: "active" | "all" = "active") {
  return useQuery({
    queryKey: queryKeys.units({ every: status }),
    queryFn: () => fetchAllPages<UnitDto>("/units", { status, sort: "code" }),
    staleTime: 60_000,
  });
}

// Products --------------------------------------------------------------------------------------
export const useProduct = (id: string) =>
  useQuery({
    queryKey: queryKeys.product(id),
    queryFn: () => api.get<ProductDto>(`/products/${id}`),
  });

/**
 * Every change to a product or to one of its variants. Each endpoint answers with the changed
 * record; the product is re-read afterwards so the page always shows what the server holds.
 */
export function useProductMutation(productId?: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: {
      method: "post" | "patch" | "put" | "delete";
      path: string;
      body?: Record<string, unknown>;
    }) => {
      if (input.method === "delete") return api.delete<unknown>(input.path);
      return api[input.method]<unknown>(input.path, input.body);
    },
    onSuccess: () =>
      invalidate(
        queryKeys.products(),
        ...(productId ? [queryKeys.product(productId) as QueryKey] : []),
      ),
  });
}

export function useCreateProduct() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => api.post<ProductDto>("/products", body),
    onSuccess: () => invalidate(queryKeys.products(), queryKeys.categories(), queryKeys.brands()),
  });
}

export const useVariantBranch = (variantId: string, branchId: string | null) =>
  useQuery({
    queryKey: queryKeys.variantBranch(variantId, branchId ?? "none"),
    queryFn: () => api.get<VariantBranchDto>(`/variants/${variantId}/branches/${branchId}`),
    enabled: branchId !== null,
  });

export type { VariantDto };
