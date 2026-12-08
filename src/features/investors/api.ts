"use client";

import type {
  InvestorChargeDto,
  InvestorDto,
  InvestorLedgerDto,
  InvestorSettlementDetailDto,
  InvestorSettlementDto,
  InvestorStoreDto,
  InvestorStorePnlDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

const ROOT = ["investors"] as const;

/** Investor stores are across branches: their lists and pages are not narrowed to one. */
export const EVERY_BRANCH = { branchId: null } as const;

/** FRN-01, 02, 04 (D-220): query keys for investors, agreements, P&L, charges and accounts. */
export const investorKeys = {
  portalUsers: (id: string) => [...ROOT, "investor", id, "portal-users"] as const,
  all: ROOT,
  investors: [...ROOT, "investors"] as const,
  investor: (id: string) => [...ROOT, "investors", id] as const,
  ledger: (id: string, query: Record<string, string>) =>
    [...ROOT, "investors", id, "ledger", query] as const,
  stores: [...ROOT, "stores"] as const,
  store: (id: string) => [...ROOT, "stores", id] as const,
  pnl: (id: string, query: Record<string, string>) =>
    [...ROOT, "stores", id, "pnl", query] as const,
  charges: [...ROOT, "charges"] as const,
  charge: (id: string) => [...ROOT, "charges", id] as const,
  settlements: [...ROOT, "settlements"] as const,
  settlement: (id: string) => [...ROOT, "settlements", id] as const,
};

export const useInvestor = (id: string | null) =>
  useQuery({
    queryKey: investorKeys.investor(id ?? ""),
    queryFn: () => api.get<InvestorDto>(`/investors/${id ?? ""}`, EVERY_BRANCH),
    enabled: id !== null,
  });

export const useInvestorStore = (id: string) =>
  useQuery({
    queryKey: investorKeys.store(id),
    queryFn: () => api.get<InvestorStoreDto>(`/investor-stores/${id}`, EVERY_BRANCH),
  });

export const useInvestorCharge = (id: string) =>
  useQuery({
    queryKey: investorKeys.charge(id),
    queryFn: () => api.get<InvestorChargeDto>(`/investor-charges/${id}`, EVERY_BRANCH),
  });

export const useInvestorLedger = (id: string, query: Record<string, string>, enabled: boolean) =>
  useQuery({
    queryKey: investorKeys.ledger(id, query),
    queryFn: () =>
      api.get<InvestorLedgerDto>(`/investors/${id}/ledger`, { ...EVERY_BRANCH, query }),
    enabled,
  });

export const useStorePnl = (id: string, query: Record<string, string> | null) =>
  useQuery({
    queryKey: investorKeys.pnl(id, query ?? {}),
    queryFn: () =>
      api.get<InvestorStorePnlDto>(`/investor-stores/${id}/pnl`, {
        ...EVERY_BRANCH,
        query: query ?? {},
      }),
    enabled: query !== null,
  });

export const useInvestorSettlement = (id: string) =>
  useQuery({
    queryKey: investorKeys.settlement(id),
    queryFn: () =>
      api.get<InvestorSettlementDetailDto>(`/investor-settlements/${id}`, EVERY_BRANCH),
  });

/** One agreement's settlements (all of them: an agreement has one a month at most). */
export const useStoreSettlements = (storeId: string | null) =>
  useQuery({
    queryKey: [...investorKeys.settlements, "store", storeId],
    queryFn: async () =>
      (
        await api.list<InvestorSettlementDto>("/investor-settlements", {
          ...EVERY_BRANCH,
          query: { investorStoreId: storeId ?? "", pageSize: "100", sort: "-periodTo" },
        })
      ).data,
    enabled: storeId !== null && storeId !== "",
  });

/** Every investor-store write. A charge moves the account and the P&L, so all is read again. */
export function useInvestorMutation<T>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "patch"; path: string; body?: unknown }) =>
      api[input.method]<T>(input.path, input.body ?? {}, EVERY_BRANCH),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ROOT }),
  });
}
