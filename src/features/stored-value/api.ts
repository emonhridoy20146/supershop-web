"use client";

import type { CustomerDto, GiftCardDto, WalletDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export const storedValueKeys = {
  cards: ["gift-cards"] as const,
  card: (id: string) => ["gift-cards", "item", id] as const,
  entries: (id: string, query: object) => ["gift-cards", "entries", id, query] as const,
  sale: (id: string) => ["gift-cards", "sale", id] as const,
  wallets: ["wallets"] as const,
  wallet: (customerId: string) => ["wallets", customerId] as const,
  walletEntries: (customerId: string, query: object) =>
    ["wallets", customerId, "entries", query] as const,
  transaction: (id: string) => ["wallets", "transaction", id] as const,
};

/** Card and wallet writes move money: refresh cards, wallets, the customer, the drawer and audit. */
export function useStoredValueMutation<T = unknown>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { path: string; body: unknown }) => api.post<T>(input.path, input.body),
    onSuccess: () =>
      Promise.all(
        [storedValueKeys.cards, storedValueKeys.wallets, ["customers"], ["shifts"], ["audit"]].map(
          (queryKey) => queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

export function useGiftCard(id: string) {
  return useQuery({
    queryKey: storedValueKeys.card(id),
    queryFn: () => api.get<GiftCardDto>(`/gift-cards/${id}`),
  });
}

export function useWallet(customerId: string, enabled = true) {
  return useQuery({
    queryKey: storedValueKeys.wallet(customerId),
    queryFn: () => api.get<WalletDto>(`/wallets/${customerId}`),
    enabled,
  });
}

const PICKER_SIZE = 20;

export const searchCustomers = async (q: string) =>
  (
    await api.list<CustomerDto>("/customers", {
      query: { q, status: "active", pageSize: PICKER_SIZE },
    })
  ).data;
