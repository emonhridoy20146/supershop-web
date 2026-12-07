"use client";

import type { RecallDto, TicketDetailDto, WarrantyServiceDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

const ROOT = ["service"] as const;

/** SVC-01…05 (D-182): query keys for tickets, warranty jobs and recalls. */
export const serviceKeys = {
  all: ROOT,
  tickets: [...ROOT, "tickets"] as const,
  ticket: (id: string) => [...ROOT, "tickets", id] as const,
  warranty: [...ROOT, "warranty"] as const,
  warrantyJob: (id: string) => [...ROOT, "warranty", id] as const,
  recalls: [...ROOT, "recalls"] as const,
  recall: (id: string) => [...ROOT, "recalls", id] as const,
};

export const useTicket = (id: string) =>
  useQuery({
    queryKey: serviceKeys.ticket(id),
    queryFn: () => api.get<TicketDetailDto>(`/tickets/${id}`),
  });

export const useWarrantyJob = (id: string) =>
  useQuery({
    queryKey: serviceKeys.warrantyJob(id),
    queryFn: () => api.get<WarrantyServiceDto>(`/warranty-services/${id}`),
  });

export const useRecall = (id: string) =>
  useQuery({
    queryKey: serviceKeys.recall(id),
    queryFn: () => api.get<RecallDto>(`/recalls/${id}`),
  });

/**
 * Every service desk write. Tickets, their warranty jobs and wallet credits touch each other
 * (and the customer's wallet), so all of those are read again afterwards.
 */
export function useServiceMutation<T>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "patch"; path: string; body?: unknown }) =>
      api[input.method]<T>(input.path, input.body ?? {}),
    onSuccess: () =>
      Promise.all(
        [ROOT, ["wallets"], ["customers"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}
