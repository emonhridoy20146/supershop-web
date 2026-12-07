"use client";

import type { CourierBookingDto, CourierRemittanceDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { saveBlob } from "@/lib/download";

export const courierKeys = {
  all: ["couriers"] as const,
  bookings: ["couriers", "bookings"] as const,
  booking: (id: string) => ["couriers", "bookings", "item", id] as const,
  remittances: ["couriers", "remittances"] as const,
  remittance: (id: string) => ["couriers", "remittances", "item", id] as const,
};

/** Bookings move orders and remittances move money: refresh couriers, orders, books, audit. */
export function useCourierMutation<T = unknown>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { path: string; body: unknown }) => api.post<T>(input.path, input.body),
    onSuccess: () =>
      Promise.all(
        [courierKeys.all, ["orders"], ["journals"], ["cash"], ["audit"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

export function useBooking(id: string) {
  return useQuery({
    queryKey: courierKeys.booking(id),
    queryFn: () => api.get<CourierBookingDto>(`/couriers/bookings/${id}`),
  });
}

export function useRemittance(id: string) {
  return useQuery({
    queryKey: courierKeys.remittance(id),
    queryFn: () => api.get<CourierRemittanceDto>(`/couriers/remittances/${id}`),
  });
}

/** Downloads the parcel's label (PDF, 100 × 150 mm) to print and stick on the parcel. */
export async function downloadLabel(booking: Pick<CourierBookingDto, "id" | "order">) {
  const { blob, fileName } = await api.download(
    `/couriers/bookings/${booking.id}/label`,
    `parcel-${booking.order.number}.pdf`,
  );
  saveBlob(fileName, blob);
}
