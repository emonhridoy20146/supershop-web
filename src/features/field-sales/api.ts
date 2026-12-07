"use client";

import type { CustomerPaymentDto, FieldDayDto, SalesOrderDto, VisitDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { collectionBody, visitBody } from "./model";

type VisitBody = ReturnType<typeof visitBody>;

export const fieldKeys = {
  all: ["field-sales"] as const,
  day: (date: string) => [...fieldKeys.all, "day", date] as const,
};

/** B2B-06: the rep's beats for a day, each customer with what they owe and the last visit. */
export function useFieldDay(date: string) {
  return useQuery({
    queryKey: fieldKeys.day(date),
    queryFn: () => api.get<FieldDayDto>("/b2b/field-day", { query: { date } }),
  });
}

/** After a visit, an order or a collection, the day, credit and B2B lists are read again. */
function useRefreshAfter() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all(
      [fieldKeys.all, ["b2b"], ["credit"], ["customers"], ["sales"]].map((queryKey) =>
        queryClient.invalidateQueries({ queryKey }),
      ),
    );
}

/** A field order as a draft, priced by the server; the same id prices it again with new lines. */
export function usePriceFieldOrder() {
  return useMutation({
    mutationFn: async (input: {
      readonly id: string;
      readonly customerId: string;
      readonly draft: SalesOrderDto | null;
      readonly lines: readonly { variantId: string; qtyMilli: number }[];
    }) =>
      input.draft
        ? api.patch<SalesOrderDto>(`/b2b/sales-orders/${input.draft.id}`, { lines: input.lines })
        : api.post<SalesOrderDto>("/b2b/field-orders", {
            id: input.id,
            customerId: input.customerId,
            notes: "Taken on a field visit",
            lines: input.lines,
          }),
  });
}

/**
 * Confirms the priced order, then records the visit that took it. An order already confirmed (a
 * retry after the visit failed to save) is not confirmed again.
 */
export function useConfirmFieldOrder() {
  const refresh = useRefreshAfter();
  return useMutation({
    mutationFn: async (input: {
      readonly order: SalesOrderDto;
      readonly visit: VisitBody;
      readonly onConfirmed: (order: SalesOrderDto) => void;
    }) => {
      const order =
        input.order.status === "draft"
          ? await api.post<SalesOrderDto>(`/b2b/sales-orders/${input.order.id}/confirm`, {})
          : input.order;
      input.onConfirmed(order);
      await api.post<VisitDto>("/b2b/visits", input.visit);
      return order;
    },
    onSuccess: refresh,
  });
}

/** Takes the money (one receipt id, so a retry never takes it twice), then records the visit. */
export function useFieldCollection() {
  const refresh = useRefreshAfter();
  return useMutation({
    mutationFn: async (input: {
      readonly payment: ReturnType<typeof collectionBody>;
      readonly visit: VisitBody;
    }) => {
      const payment = await api.post<CustomerPaymentDto>("/customer-payments", input.payment);
      await api.post<VisitDto>("/b2b/visits", input.visit);
      return payment;
    },
    onSuccess: refresh,
  });
}

/** A visit with no order and no money: no order, shop closed, or not reached. */
export function useRecordVisit() {
  const refresh = useRefreshAfter();
  return useMutation({
    mutationFn: (visit: VisitBody) => api.post<VisitDto>("/b2b/visits", visit),
    onSuccess: refresh,
  });
}
