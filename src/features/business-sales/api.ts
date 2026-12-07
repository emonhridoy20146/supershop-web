"use client";

import type {
  B2bPriceListDto,
  BeatDto,
  BusinessCustomerDto,
  ChallanDto,
  QuoteDto,
  SalesOrderDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

const ROOT = ["b2b"] as const;

export const b2bKeys = {
  all: ROOT,
  customers: [...ROOT, "customers"] as const,
  customer: (id: string) => [...ROOT, "customers", id] as const,
  priceLists: [...ROOT, "price-lists"] as const,
  priceList: (id: string) => [...ROOT, "price-lists", id] as const,
  quotes: [...ROOT, "quotes"] as const,
  quote: (id: string) => [...ROOT, "quotes", id] as const,
  orders: [...ROOT, "sales-orders"] as const,
  order: (id: string) => [...ROOT, "sales-orders", id] as const,
  challans: [...ROOT, "challans"] as const,
  challan: (id: string) => [...ROOT, "challans", id] as const,
  beats: [...ROOT, "beats"] as const,
  beat: (id: string) => [...ROOT, "beats", id] as const,
};

export const useBusinessCustomer = (id: string) =>
  useQuery({
    queryKey: b2bKeys.customer(id),
    queryFn: () => api.get<BusinessCustomerDto>(`/b2b/customers/${id}`),
    enabled: id !== "",
  });

/** Active price lists, for the company form's choice. */
export const useActivePriceLists = () =>
  useQuery({
    queryKey: [...b2bKeys.priceLists, "active"],
    queryFn: () =>
      api.get<B2bPriceListDto[]>("/b2b/price-lists", {
        query: { active: true, pageSize: 100, sort: "name" },
      }),
  });

export const usePriceList = (id: string) =>
  useQuery({
    queryKey: b2bKeys.priceList(id),
    queryFn: () => api.get<B2bPriceListDto>(`/b2b/price-lists/${id}`),
  });

export const useQuote = (id: string) =>
  useQuery({ queryKey: b2bKeys.quote(id), queryFn: () => api.get<QuoteDto>(`/b2b/quotes/${id}`) });

export const useSalesOrder = (id: string) =>
  useQuery({
    queryKey: b2bKeys.order(id),
    queryFn: () => api.get<SalesOrderDto>(`/b2b/sales-orders/${id}`),
  });

export const useChallan = (id: string) =>
  useQuery({
    queryKey: b2bKeys.challan(id),
    queryFn: () => api.get<ChallanDto>(`/b2b/challans/${id}`),
  });

export const useBeat = (id: string) =>
  useQuery({ queryKey: b2bKeys.beat(id), queryFn: () => api.get<BeatDto>(`/b2b/beats/${id}`) });

/**
 * Every B2B write: customers, price lists, quotes, orders, challans and beats touch each other
 * (and credit), so all B2B and credit queries are read again afterwards.
 */
export function useB2bMutation<T>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "patch"; path: string; body?: unknown }) =>
      api[input.method]<T>(input.path, input.body ?? {}),
    onSuccess: () =>
      Promise.all(
        [ROOT, ["credit"], ["customers"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}
