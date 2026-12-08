"use client";

import type {
  InvestorChargeDto,
  InvestorLedgerDto,
  InvestorPortalOverviewDto,
  InvestorSettlementDetailDto,
  InvestorSettlementDto,
  InvestorStoreDto,
  InvestorStorePnlDto,
} from "@supershop/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { PORTAL_PAGE_SIZE } from "@/features/supplier-portal/api";
import { api, type Query } from "@/lib/api";

/**
 * FRN-05 (D-222): the investor portal's reads. The investor comes from the session; the API
 * answers only with their own rows, read only. Portal requests carry no back-office branch.
 */
export const INVESTOR_PORTAL_API = "/investor-portal";
const NO_BRANCH = { branchId: null } as const;

export const investorPortalKeys = {
  all: ["investor-portal"] as const,
  overview: ["investor-portal", "overview"] as const,
  store: (id: string) => ["investor-portal", "stores", id] as const,
  pnl: (id: string, query: Record<string, string>) =>
    ["investor-portal", "stores", id, "pnl", query] as const,
  list: (path: string, query: Query) => ["investor-portal", "list", path, query] as const,
  settlement: (id: string) => ["investor-portal", "settlements", id] as const,
  ledger: (query: Record<string, string>) => ["investor-portal", "ledger", query] as const,
};

export const useInvestorOverview = () =>
  useQuery({
    queryKey: investorPortalKeys.overview,
    queryFn: () => api.get<InvestorPortalOverviewDto>(INVESTOR_PORTAL_API, NO_BRANCH),
  });

export const usePortalStore = (id: string) =>
  useQuery({
    queryKey: investorPortalKeys.store(id),
    queryFn: () =>
      api.get<InvestorStoreDto>(
        `${INVESTOR_PORTAL_API}/stores/${encodeURIComponent(id)}`,
        NO_BRANCH,
      ),
  });

export const usePortalStorePnl = (id: string, query: Record<string, string> | null) =>
  useQuery({
    queryKey: investorPortalKeys.pnl(id, query ?? {}),
    queryFn: () =>
      api.get<InvestorStorePnlDto>(`${INVESTOR_PORTAL_API}/stores/${encodeURIComponent(id)}/pnl`, {
        ...NO_BRANCH,
        query: query ?? {},
      }),
    enabled: query !== null,
  });

/** One page of the investor's settlements or charges. */
export function useInvestorPortalList<T>(path: "settlements" | "charges", query: Query) {
  return useQuery({
    queryKey: investorPortalKeys.list(path, query),
    queryFn: () =>
      api.list<T>(`${INVESTOR_PORTAL_API}/${path}`, {
        ...NO_BRANCH,
        query: { ...query, pageSize: PORTAL_PAGE_SIZE },
      }),
    placeholderData: keepPreviousData,
  });
}

export const usePortalSettlements = (query: Query) =>
  useInvestorPortalList<InvestorSettlementDto>("settlements", query);

export const usePortalCharges = (query: Query) =>
  useInvestorPortalList<InvestorChargeDto>("charges", query);

export const usePortalSettlement = (id: string) =>
  useQuery({
    queryKey: investorPortalKeys.settlement(id),
    queryFn: () =>
      api.get<InvestorSettlementDetailDto>(
        `${INVESTOR_PORTAL_API}/settlements/${encodeURIComponent(id)}`,
        NO_BRANCH,
      ),
  });

export const usePortalLedger = (query: Record<string, string>, enabled: boolean) =>
  useQuery({
    queryKey: investorPortalKeys.ledger(query),
    queryFn: () =>
      api.get<InvestorLedgerDto>(`${INVESTOR_PORTAL_API}/ledger`, { ...NO_BRANCH, query }),
    enabled,
  });

/** The settlement's signed statement, as the business prints it. */
export const downloadPortalStatement = (settlement: Pick<InvestorSettlementDto, "id" | "number">) =>
  api.download(
    `${INVESTOR_PORTAL_API}/settlements/${encodeURIComponent(settlement.id)}/statement.pdf`,
    `settlement-${settlement.number}.pdf`,
    NO_BRANCH,
  );
