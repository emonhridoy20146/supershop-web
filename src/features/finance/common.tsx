"use client";

import type { AccountDto, AccountType, CashAccountDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { accountKeys } from "@/features/accounting/account-keys";
import { useCashAccounts } from "@/features/cash/api";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { api, ApiError } from "@/lib/api";

export const financeKeys = {
  all: ["finance"] as const,
  list: (kind: string, query: object) => ["finance", kind, query] as const,
  one: (kind: string, id: string) => ["finance", kind, "one", id] as const,
};

/** Every finance write: lists, the cash book, the journal and the audit trail refresh. */
export function useFinanceMutation<T = unknown>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "patch" | "put"; path: string; body?: unknown }) =>
      api[input.method]<T>(input.path, input.body),
    onSuccess: () =>
      Promise.all(
        [financeKeys.all, ["cash"], ["accounts"], ["audit"], ["suppliers"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

/** Safes, banks and wallets a branch can pay from or receive into — never a till (D-139). */
export function MoneyAccountSelect({
  id,
  value,
  onChange,
  branchId,
  invalid,
  ariaLabel,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  branchId?: string;
  invalid?: boolean;
  ariaLabel?: string;
}) {
  const accounts = useCashAccounts({ status: "active", ...(branchId ? { branchId } : {}) });
  const options = (accounts.data ?? [])
    .filter((account: CashAccountDto) => account.type !== "till")
    .map((account) => ({
      value: account.id,
      label: `${account.name}${account.branch ? ` · ${account.branch.code}` : " · all branches"}`,
    }));
  return (
    <SelectControl
      id={id}
      value={value}
      onChange={onChange}
      invalid={invalid}
      ariaLabel={ariaLabel}
      placeholder={accounts.isPending ? "Loading…" : "Choose the safe, bank or wallet"}
      options={options}
    />
  );
}

/** An active account of one class of the chart, with the default kept as "the usual one". */
export function LedgerAccountSelect({
  id,
  type,
  value,
  onChange,
  defaultLabel,
}: {
  id: string;
  type: AccountType;
  value: string;
  onChange: (value: string) => void;
  defaultLabel: string;
}) {
  const accounts = useQuery({
    queryKey: accountKeys.all,
    queryFn: () => api.get<AccountDto[]>("/accounts"),
    staleTime: 60_000,
  });
  return (
    <SelectControl
      id={id}
      value={value}
      onChange={onChange}
      placeholder={defaultLabel}
      noneLabel={defaultLabel}
      options={(accounts.data ?? [])
        .filter((account) => account.type === type && account.isActive)
        .map((account) => ({ value: account.id, label: `${account.code} · ${account.name}` }))}
    />
  );
}

/** The API's own words for what is wrong: its field messages when it names fields. */
export function detailedError(error: unknown): string {
  if (error instanceof ApiError) {
    const fields = error.fieldErrors.map((issue) => issue.message);
    if (fields.length > 0) return fields.join(" ");
  }
  return errorMessage(error);
}
