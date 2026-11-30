"use client";

import type { CashAccountDto, CashAccountType } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

/** Cash and bank data is cached under "cash"; any write refreshes it and the books. */
export const cashKeys = {
  all: ["cash"] as const,
  accounts: (query: object) => ["cash", "accounts", query] as const,
};

/**
 * The cash accounts the acting branch can use: its till and safe, its own and company-wide bank
 * accounts and wallets (D-101). `status` "all" includes switched-off ones.
 */
export function useCashAccounts(
  query: { type?: CashAccountType; status?: "active" | "inactive" | "all"; branchId?: string } = {},
  options: { enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: cashKeys.accounts(query),
    queryFn: () => api.get<CashAccountDto[]>("/cash-accounts", { query: { ...query } }),
    enabled: options.enabled ?? true,
  });
}

export function useCashMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "patch"; path: string; body: unknown }) =>
      input.method === "post"
        ? api.post<unknown>(input.path, input.body)
        : api.patch<unknown>(input.path, input.body),
    onSuccess: () =>
      Promise.all(
        [cashKeys.all, ["accounts"], ["reports"], ["purchasing"], ["cheques"], ["expenses"]].map(
          (queryKey) => queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

/** "Branch safe · B49", "City Bank · company": how an account is named in a list. */
export function cashAccountLabel(account: Pick<CashAccountDto, "name" | "branch">): string {
  return `${account.name} · ${account.branch ? account.branch.code : "company"}`;
}
