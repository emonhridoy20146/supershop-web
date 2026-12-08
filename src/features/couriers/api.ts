"use client";

import type {
  CourierBookingDto,
  CourierLocationDto,
  CourierLocationGapDto,
  CourierLocationLevel,
  CourierLocationMapDto,
  CourierLocationSyncResultDto,
  CourierProvider,
  CourierRemittanceDto,
  CourierRiskCheckDto,
  GeocodeResultDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchAllPages } from "@/features/settings/api";
import { api } from "@/lib/api";
import { saveBlob } from "@/lib/download";

export const courierKeys = {
  all: ["couriers"] as const,
  bookings: ["couriers", "bookings"] as const,
  booking: (id: string) => ["couriers", "bookings", "item", id] as const,
  remittances: ["couriers", "remittances"] as const,
  remittance: (id: string) => ["couriers", "remittances", "item", id] as const,
  locations: ["couriers", "locations"] as const,
  maps: ["couriers", "location-maps"] as const,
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

/** INT-14: a courier's cities, zones of a city, or areas of a zone, every one (for pickers). */
export function useCourierLocationOptions(
  courier: CourierProvider,
  level: CourierLocationLevel,
  parentId: string,
  enabled: boolean,
) {
  return useQuery({
    queryKey: [...courierKeys.locations, "options", courier, level, parentId] as const,
    queryFn: () =>
      fetchAllPages<CourierLocationDto>("/couriers/locations", {
        courier,
        level,
        ...(parentId ? { parentId } : {}),
      }),
    enabled,
    staleTime: 60_000,
  });
}

/** INT-14: places our recent orders went to that the courier cannot be booked for yet. */
export function useLocationGaps(courier: CourierProvider, days: string) {
  return useQuery({
    queryKey: [...courierKeys.maps, "gaps", courier, days] as const,
    queryFn: () =>
      api.get<CourierLocationGapDto[]>("/couriers/location-maps/gaps", {
        query: { courier, days },
      }),
  });
}

/** INT-13…15: mapping, syncing, importing, checking a phone, reading an address. */
export function useLocationMutation() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: courierKeys.all });
  return {
    save: useMutation({
      mutationFn: (body: object) => api.put<CourierLocationMapDto>("/couriers/location-maps", body),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) =>
        api.delete<unknown>(`/couriers/location-maps/${encodeURIComponent(id)}`),
      onSuccess: refresh,
    }),
    sync: useMutation({
      mutationFn: (courier: CourierProvider) =>
        api.post<CourierLocationSyncResultDto>("/couriers/locations/sync", { courier }),
      onSuccess: refresh,
    }),
    importFile: useMutation({
      mutationFn: (body: object) =>
        api.post<CourierLocationSyncResultDto>("/couriers/locations/import", body),
      onSuccess: refresh,
    }),
    checkPhone: useMutation({
      mutationFn: (body: { branchId: string; phone: string; fresh: boolean }) =>
        api.post<CourierRiskCheckDto>("/couriers/risk-checks", body),
    }),
    /** INT-15: reads a typed address into admin levels; nothing is saved on an order. */
    geocode: useMutation({
      mutationFn: (body: { address: string; fresh: boolean }) =>
        api.post<GeocodeResultDto>("/couriers/geocode", body),
    }),
  };
}
