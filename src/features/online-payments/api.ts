"use client";

import type { GatewaySettlementDto, PaymentIntentDto, PaymentRefundDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export const onlinePaymentKeys = {
  all: ["online-payments"] as const,
  intents: ["online-payments", "intents"] as const,
  intent: (id: string) => ["online-payments", "intents", "item", id] as const,
  refunds: ["online-payments", "refunds"] as const,
  refund: (id: string) => ["online-payments", "refunds", "item", id] as const,
  settlements: ["online-payments", "settlements"] as const,
  settlement: (id: string) => ["online-payments", "settlements", "item", id] as const,
  reconciliation: (query: object) => ["online-payments", "reconciliation", query] as const,
};

/** Refunds, settlements and their postings move money: refresh payments, orders, books, audit. */
export function useOnlinePaymentMutation<T = unknown>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { path: string; body: unknown }) => api.post<T>(input.path, input.body),
    onSuccess: () =>
      Promise.all(
        [onlinePaymentKeys.all, ["orders"], ["journals"], ["cash"], ["audit"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

export function useIntent(id: string) {
  return useQuery({
    queryKey: onlinePaymentKeys.intent(id),
    queryFn: () => api.get<PaymentIntentDto>(`/online-payments/intents/${id}`),
  });
}

export function useRefund(id: string) {
  return useQuery({
    queryKey: onlinePaymentKeys.refund(id),
    queryFn: () => api.get<PaymentRefundDto>(`/online-payments/refunds/${id}`),
  });
}

export function useSettlement(id: string) {
  return useQuery({
    queryKey: onlinePaymentKeys.settlement(id),
    queryFn: () => api.get<GatewaySettlementDto>(`/online-payments/settlements/${id}`),
  });
}
