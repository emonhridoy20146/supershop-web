"use client";

import type { AdBillDto, AdBookingDto, AdPerformanceDto } from "@supershop/shared";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type RequestOptions } from "@/lib/api";
import { performanceQuery } from "./bills-model";

/** ADS-01 (D-224): supplier ad bookings; ADS-02 (D-225): their proof of play and bills. */

const ROOT = ["ad-bookings"] as const;
const BILLS = ["ad-bills"] as const;

export const adBookingKeys = {
  all: ROOT,
  list: (query: unknown) => [...ROOT, "list", query] as const,
  one: (id: string) => [...ROOT, "one", id] as const,
};

export const adBillKeys = {
  all: BILLS,
  list: (query: unknown) => [...BILLS, "list", query] as const,
  one: (id: string) => [...BILLS, "one", id] as const,
  ofBooking: (bookingId: string) => [...BILLS, "booking", bookingId] as const,
  latest: (bookingId: string) => [...BILLS, "latest", bookingId] as const,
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

/**
 * Proof of play over a period (empty dates: the whole run so far). The staff page and the
 * supplier portal read the same shape from their own paths.
 */
export function useAdPerformance(
  path: string,
  range: { from: string; to: string },
  options: RequestOptions = {},
) {
  const query = performanceQuery(range);
  return useQuery({
    queryKey: ["ad-performance", path, query],
    queryFn: () => api.get<AdPerformanceDto>(path, { ...options, query }),
    placeholderData: keepPreviousData,
  });
}

export const useAdBill = (id: string) =>
  useQuery({
    queryKey: adBillKeys.one(id),
    queryFn: () => api.get<AdBillDto>(`/ad-bills/${id}`),
  });

/** A booking's bills, newest first; a booking has a handful at most. */
const BOOKING_BILLS_PAGE = 100;

export const useBookingBills = (bookingId: string) =>
  useQuery({
    queryKey: adBillKeys.ofBooking(bookingId),
    queryFn: () =>
      api.list<AdBillDto>("/ad-bills", {
        query: { bookingId, sort: "-number", pageSize: BOOKING_BILLS_PAGE },
      }),
  });

/** The booking's latest bill still issued: the only one that may be cancelled. */
export const useLatestBill = (bookingId: string) =>
  useQuery({
    queryKey: adBillKeys.latest(bookingId),
    queryFn: async () => {
      const result = await api.list<AdBillDto>("/ad-bills", {
        query: { bookingId, status: "posted", sort: "-number", pageSize: 1 },
      });
      return result.data[0] ?? null;
    },
  });

/** Billing or cancelling a bill changes the bills and what the booking has left to bill. */
export function useAdBillMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { path: string; body: unknown }) =>
      api.post<AdBillDto>(input.path, input.body),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: adBillKeys.all }),
        queryClient.invalidateQueries({ queryKey: ["ad-performance"] }),
      ]),
  });
}
