"use client";

import {
  businessDateOf,
  type InvestorChargeDto,
  type InvestorDto,
  type InvestorStoreDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { EntityPicker } from "@/components/entity-picker";
import { usePeriodState } from "@/features/analytics/insight-parts";
import type { InsightPeriod } from "@/features/analytics/insights-model";
import { Money } from "@/components/money";
import { Badge } from "@/components/ui/badge";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { formatPercent } from "@/lib/format";
import { EVERY_BRANCH, investorKeys } from "./api";
import {
  AGREEMENT_STATE_TONES,
  agreementState,
  agreementStateText,
  balanceView,
  CHARGE_STATE_LABELS,
  CHARGE_STATE_TONES,
  chargeState,
  recentFrom,
  type Ref,
} from "./investor-model";

const PICKER_SIZE = 20;
/** The most agreements one list call returns (the API's page limit). */
const AGREEMENTS_SIZE = 100;

/** Today's business day (Dhaka). */
export const businessToday = () => businessDateOf(new Date());

/** The investor's account: who owes whom, and how much. */
export function Balance({
  balancePaisa,
  forInvestor = false,
}: {
  balancePaisa: number;
  /** In the investor's own words, on their portal. */
  forInvestor?: boolean;
}) {
  const view = balanceView(balancePaisa, forInvestor);
  return (
    <span className="inline-flex flex-wrap items-baseline gap-1">
      <span className="text-xs text-muted-foreground">{view.label}</span>
      <Money value={view.amount} />
    </span>
  );
}

export function AgreementBadge({
  store,
  today,
}: {
  store: Pick<InvestorStoreDto, "current" | "startsOn" | "endsOn">;
  today: string;
}) {
  return (
    <Badge tone={AGREEMENT_STATE_TONES[agreementState(store, today)]}>
      {agreementStateText(store, today)}
    </Badge>
  );
}

export function ChargeStateBadge({
  charge,
}: {
  charge: Pick<InvestorChargeDto, "voidedAt" | "settlementId">;
}) {
  const state = chargeState(charge);
  return <Badge tone={CHARGE_STATE_TONES[state]}>{CHARGE_STATE_LABELS[state]}</Badge>;
}

export const shareText = (store: Pick<InvestorStoreDto, "profitShareBp">) =>
  `${formatPercent(store.profitShareBp)} of gross profit`;

export const storeLabel = (store: {
  readonly branch: { readonly name: string };
  readonly investor: { readonly name: string };
}) => `${store.branch.name} · ${store.investor.name}`;

const searchInvestors = async (q: string): Promise<Ref[]> =>
  (
    await api.list<InvestorDto>("/investors", {
      ...EVERY_BRANCH,
      query: { q, isActive: "true", pageSize: PICKER_SIZE },
    })
  ).data.map((investor) => ({ id: investor.id, label: `${investor.code} · ${investor.name}` }));

/** An active investor, found by code or name. */
export function InvestorPicker({
  id,
  value,
  onChange,
  invalid,
}: {
  id: string;
  value: Ref | null;
  onChange: (value: Ref | null) => void;
  invalid?: boolean;
}) {
  return (
    <EntityPicker<Ref>
      id={id}
      value={value}
      onChange={onChange}
      search={searchInvestors}
      getKey={(ref) => ref.id}
      renderOption={(ref) => ref.label}
      renderValue={(ref) => ref.label}
      placeholder="Search investor code or name"
      queryKey={[...investorKeys.investors, "pick"]}
      invalid={invalid}
    />
  );
}

/** The agreements a charge can go to: one investor's, or every one, those in force first. */
export function useAgreements(investorId: string | null) {
  const query = {
    pageSize: String(AGREEMENTS_SIZE),
    sort: "-startsOn",
    ...(investorId ? { investorId } : {}),
  };
  return useQuery({
    queryKey: [...investorKeys.stores, "options", query],
    queryFn: async () => {
      const result = await api.list<InvestorStoreDto>("/investor-stores", {
        ...EVERY_BRANCH,
        query,
      });
      return [...result.data].sort((a, b) => Number(b.current) - Number(a.current));
    },
  });
}

/** Choose one of the agreements `useAgreements` gave. */
export function AgreementSelect({
  id,
  stores,
  value,
  onChange,
  today,
}: {
  id: string;
  stores: readonly InvestorStoreDto[];
  value: string;
  onChange: (storeId: string) => void;
  today: string;
}) {
  return (
    <SelectControl
      id={id}
      value={value}
      onChange={onChange}
      placeholder="Choose the investor store"
      options={stores.map((store) => ({
        value: store.id,
        label: `${storeLabel(store)} (${agreementStateText(store, today)})`,
      }))}
    />
  );
}

/**
 * The dates of an investor statement or store P&L: the last twelve months through today unless
 * the address names others (the analytics default stops at yesterday; an account includes today).
 */
export function useInvestorPeriod(): {
  period: InsightPeriod;
  set: (patch: Record<string, string | null>) => void;
} {
  const { period, values, set } = usePeriodState({});
  const today = businessToday();
  const chosen = Boolean(values.from ?? values.to);
  return { period: chosen ? period : { from: recentFrom(today), to: today, branchId: "" }, set };
}
