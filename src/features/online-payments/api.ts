"use client";

import type {
  BanglaQrSetupDto,
  GatewaySettlementDto,
  PaymentDisputeDto,
  PaymentIntentDto,
  PaymentRefundDto,
} from "@supershop/shared";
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
  disputes: ["online-payments", "disputes"] as const,
  dispute: (id: string) => ["online-payments", "disputes", "item", id] as const,
  banglaQr: ["online-payments", "bangla-qr"] as const,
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

export function useDispute(id: string) {
  return useQuery({
    queryKey: onlinePaymentKeys.dispute(id),
    queryFn: () => api.get<PaymentDisputeDto>(`/online-payments/disputes/${id}`),
  });
}

/** PAY-11: each outlet's Bangla QR account as the acquirer sees it. */
export function useBanglaQrSetup() {
  return useQuery({
    queryKey: onlinePaymentKeys.banglaQr,
    queryFn: () => api.get<BanglaQrSetupDto>("/online-payments/bangla-qr/setup"),
  });
}
