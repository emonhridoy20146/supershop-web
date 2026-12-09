"use client";

import type { AdBookingDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

/** ADS-01 (D-224): supplier ad bookings. */

const ROOT = ["ad-bookings"] as const;

export const adBookingKeys = {
  all: ROOT,
  list: (query: unknown) => [...ROOT, "list", query] as const,
  one: (id: string) => [...ROOT, "one", id] as const,
};

export const useAdBooking = (id: string) =>
  useQuery({
    queryKey: adBookingKeys.one(id),
    queryFn: () => api.get<AdBookingDto>(`/ad-bookings/${id}`),
  });

/** Every write changes a booking (and a display booking's playlist): refresh both. */
export function useAdBookingMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "patch"; path: string; body: unknown }) =>
      api[input.method]<AdBookingDto>(input.path, input.body),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: adBookingKeys.all }),
        queryClient.invalidateQueries({ queryKey: ["display-ads"] }),
      ]),
  });
}
