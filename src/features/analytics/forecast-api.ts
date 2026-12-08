"use client";

import type {
  ForecastCalendarDto,
  ForecastDetailDto,
  ForecastEventDto,
  ForecastRunResultDto,
  StandardForecastEventKey,
} from "@supershop/shared";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export const FORECASTING = "/forecasting";

export const forecastKeys = {
  all: ["forecasting"] as const,
  forecasts: (query: object) => ["forecasting", "forecasts", query] as const,
  detail: (variantId: string, branchId: string, historyDays: number) =>
    ["forecasting", "forecast", variantId, branchId, historyDays] as const,
  events: (query: object) => ["forecasting", "events", "list", query] as const,
  event: (id: string) => ["forecasting", "events", "one", id] as const,
  assortment: (query: object) => ["forecasting", "assortment", query] as const,
  affinity: (query: object) => ["forecasting", "affinity", query] as const,
};

/** BIZ-03: one product's forecast at a branch, with its recent history. */
export function useForecastDetail(variantId: string, branchId: string, historyDays: number) {
  return useQuery({
    queryKey: forecastKeys.detail(variantId, branchId, historyDays),
    queryFn: () =>
      api.get<ForecastDetailDto>(`${FORECASTING}/forecasts/${encodeURIComponent(variantId)}`, {
        query: { branchId, historyDays },
      }),
    enabled: branchId !== "",
    placeholderData: keepPreviousData,
  });
}

/** The forecast run also counts its rows; the classes run does not. */
type RunResult = Omit<ForecastRunResultDto, "rows"> & Partial<Pick<ForecastRunResultDto, "rows">>;

/** Works the forecast (or the classes) out again now instead of waiting for the night. */
export function useForecastRun(what: "forecasts" | "assortment") {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (branchId: string | null) =>
      api.post<RunResult>(`${FORECASTING}/${what}/run`, { branchId }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: forecastKeys.all }),
  });
}

export function useForecastEvent(id: string) {
  return useQuery({
    queryKey: forecastKeys.event(id),
    queryFn: () => api.get<ForecastEventDto>(`${FORECASTING}/events/${encodeURIComponent(id)}`),
  });
}

export function useForecastEventMutation() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: forecastKeys.all });
  return {
    create: useMutation({
      mutationFn: (body: object) => api.post<ForecastEventDto>(`${FORECASTING}/events`, body),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, body }: { id: string; body: object }) =>
        api.patch<ForecastEventDto>(`${FORECASTING}/events/${encodeURIComponent(id)}`, body),
      onSuccess: refresh,
    }),
  };
}

/** BIZ-11/12 (D-214): the event calendar for a window, with the promotions in it. */
export function useForecastCalendar(from: string, to: string, branchId: string, enabled = true) {
  return useQuery({
    enabled,
    queryKey: ["forecasting", "calendar", from, to, branchId] as const,
    queryFn: () =>
      api.get<ForecastCalendarDto>(`${FORECASTING}/calendar`, {
        query: { from, to, ...(branchId ? { branchId } : {}) },
      }),
    placeholderData: keepPreviousData,
  });
}

/** Confirm or remove one cycle's dates, add the standard calendar, set a promotion's lift. */
export function useCalendarMutation() {
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all(
      [forecastKeys.all, ["promotions"]].map((queryKey) =>
        queryClient.invalidateQueries({ queryKey }),
      ),
    );
  const datesPath = (id: string, cycle: string) =>
    `${FORECASTING}/events/${encodeURIComponent(id)}/dates/${encodeURIComponent(cycle)}`;
  return {
    confirm: useMutation({
      mutationFn: (input: {
        id: string;
        cycle: string;
        body: { startsOn: string; endsOn: string; note: string | null };
      }) => api.put<ForecastEventDto>(datesPath(input.id, input.cycle), input.body),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (input: { id: string; cycle: string }) =>
        api.delete<ForecastEventDto>(datesPath(input.id, input.cycle)),
      onSuccess: refresh,
    }),
    standard: useMutation({
      mutationFn: (body: { keys: readonly StandardForecastEventKey[]; activate: boolean }) =>
        api.post<ForecastEventDto[]>(`${FORECASTING}/events/standard`, body),
      onSuccess: refresh,
    }),
    lift: useMutation({
      mutationFn: (input: { promotionId: string; upliftBp: number | null }) =>
        api.put<unknown>(
          `${FORECASTING}/promotions/${encodeURIComponent(input.promotionId)}/lift`,
          { upliftBp: input.upliftBp },
        ),
      onSuccess: refresh,
    }),
  };
}
