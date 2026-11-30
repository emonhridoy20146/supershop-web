"use client";

import type { CustomerPaymentDto, SaleDto, SaleReturnDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

/** Sales, returns and receipts are cached under "sales"; collections under "collections". */
export const saleKeys = {
  all: ["sales"] as const,
  list: (query: object) => ["sales", "list", query] as const,
  detail: (id: string) => ["sales", "detail", id] as const,
  receipt: (id: string) => ["sales", "receipt", id] as const,
  saleReturn: (id: string) => ["sales", "return", id] as const,
  returns: (query: object) => ["sales", "returns", query] as const,
};

export const collectionKeys = {
  all: ["collections"] as const,
  list: (query: object) => ["collections", "list", query] as const,
  detail: (id: string) => ["collections", "detail", id] as const,
};

export const useSale = (id: string) =>
  useQuery({ queryKey: saleKeys.detail(id), queryFn: () => api.get<SaleDto>(`/sales/${id}`) });

export const useSaleReturn = (id: string) =>
  useQuery({
    queryKey: saleKeys.saleReturn(id),
    queryFn: () => api.get<SaleReturnDto>(`/sale-returns/${id}`),
  });

export const useCollection = (id: string) =>
  useQuery({
    queryKey: collectionKeys.detail(id),
    queryFn: () => api.get<CustomerPaymentDto>(`/customer-payments/${id}`),
  });

/**
 * A sale, return, void or collection changes stock, the drawer, credit and points: every query
 * that shows them is refreshed afterwards.
 */
export function useMoneyMutation<T>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { path: string; body: unknown }) => api.post<T>(input.path, input.body),
    onSuccess: () =>
      Promise.all(
        [
          saleKeys.all,
          collectionKeys.all,
          ["credit"],
          ["customers"],
          ["shifts"],
          ["inventory"],
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      ),
  });
}
