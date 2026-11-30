"use client";

import type { AccountDto, ExpenseCategoryDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

/** Expenses, drawings and journals are cached under these keys; a write refreshes the books. */
export const expenseKeys = {
  all: ["expenses"] as const,
  categories: ["expenses", "categories"] as const,
  list: (query: object) => ["expenses", "list", query] as const,
  detail: (id: string) => ["expenses", "detail", id] as const,
  recurring: (query: object) => ["expenses", "recurring", query] as const,
};

export const ledgerKeys = {
  journals: (query: object) => ["accounts", "journals", query] as const,
  journal: (id: string) => ["accounts", "journal", id] as const,
  owner: (query: object) => ["accounts", "owner", query] as const,
};

export function useExpenseCategories(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: expenseKeys.categories,
    queryFn: () => api.get<ExpenseCategoryDto[]>("/expense-categories"),
    enabled: options.enabled ?? true,
  });
}

/** The chart of accounts (for a category's account and journal lines). */
export function useChartAccounts(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ["accounts"],
    queryFn: () => api.get<AccountDto[]>("/accounts"),
    enabled: options.enabled ?? true,
  });
}

/** Any expense, drawing or journal write: money and the books both move. */
export function useLedgerMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "patch"; path: string; body: unknown }) =>
      input.method === "post"
        ? api.post<unknown>(input.path, input.body)
        : api.patch<unknown>(input.path, input.body),
    onSuccess: () =>
      Promise.all(
        [expenseKeys.all, ["accounts"], ["cash"], ["reports"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

/** A number the list endpoint adds to its paging meta (e.g. the total of what matched). */
export function metaNumber(meta: object | undefined, key: string): number | null {
  if (!meta || !(key in meta)) return null;
  const value: unknown = (meta as Record<string, unknown>)[key];
  return typeof value === "number" ? value : null;
}

/** Expense accounts in use: where a category may post. */
export function expenseAccounts(accounts: readonly AccountDto[]): AccountDto[] {
  return accounts
    .filter((account) => account.type === "expense" && account.isActive)
    .sort((a, b) => a.code.localeCompare(b.code, "en"));
}
