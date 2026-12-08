"use client";

import type { VatApprovalSlot, VatRateChangeDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/features/auth/session";
import { api } from "@/lib/api";

const ROOT = ["vat-rate-changes"] as const;

export const vatRateKeys = {
  all: ROOT,
  list: (query: object) => [...ROOT, "list", query] as const,
  one: (id: string) => [...ROOT, "one", id] as const,
  pendingFor: (productId: string) => [...ROOT, "pending", productId] as const,
};

export const useVatRateChange = (id: string) =>
  useQuery({
    queryKey: vatRateKeys.one(id),
    queryFn: () => api.get<VatRateChangeDto>(`/vat-rate-changes/${id}`),
  });

/** The product's waiting request, if any (one at a time). */
export const usePendingVatRequest = (productId: string) =>
  useQuery({
    queryKey: vatRateKeys.pendingFor(productId),
    queryFn: async () =>
      (
        await api.get<VatRateChangeDto[]>("/vat-rate-changes", {
          query: { productId, status: "pending", pageSize: 1 },
        })
      )[0] ?? null,
  });

type Action =
  | { kind: "request"; body: unknown }
  | { kind: "approve"; id: string; as: VatApprovalSlot }
  | { kind: "reject"; id: string; reason: string }
  | { kind: "cancel"; id: string };

/** Every write changes the request lists and, once applied, the product. */
export function useVatRateAction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (action: Action) => {
      if (action.kind === "request")
        return api.post<VatRateChangeDto>("/vat-rate-changes", action.body);
      if (action.kind === "approve")
        return api.post<VatRateChangeDto>(`/vat-rate-changes/${action.id}/approve`, {
          as: action.as,
        });
      if (action.kind === "reject")
        return api.post<VatRateChangeDto>(`/vat-rate-changes/${action.id}/reject`, {
          reason: action.reason,
        });
      return api.post<VatRateChangeDto>(`/vat-rate-changes/${action.id}/cancel`);
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ROOT }),
        queryClient.invalidateQueries({ queryKey: ["products"] }),
      ]),
  });
}

/** Which of the two approvals the signed-in person holds. */
export function useHeldSlots(): Readonly<Record<VatApprovalSlot, boolean>> {
  const { can } = useSession();
  return { vat: can("vat_rate.approve_vat"), finance: can("vat_rate.approve_finance") };
}

const SETTINGS_KEY = ["settings", "sales.vatRateApproval"] as const;

/**
 * True while VAT-rate changes need approval. People who cannot read settings get the default
 * (on); the API refuses a direct change while it is on either way.
 */
export function useVatApprovalOn(): boolean {
  const { can } = useSession();
  const readable = can("settings.view");
  const settings = useQuery({
    queryKey: SETTINGS_KEY,
    queryFn: () => api.get<{ key: string; value: unknown }[]>("/settings"),
    enabled: readable,
    staleTime: 60_000,
  });
  if (!readable) return true;
  const found = settings.data?.find((setting) => setting.key === "sales.vatRateApproval");
  return found ? found.value !== false : true;
}
