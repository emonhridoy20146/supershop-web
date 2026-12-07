"use client";

import type {
  AnalyticsRefreshResultDto,
  AnalyticsResultDto,
  AnalyticsScheduleDto,
  AnalyticsScheduleRunDto,
  AnalyticsSendResultDto,
  AnalyticsStatusDto,
} from "@supershop/shared";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { saveBlob } from "@/lib/download";

export const analyticsKeys = {
  all: ["analytics"] as const,
  status: ["analytics", "status"] as const,
  query: (body: object) => ["analytics", "query", body] as const,
  schedules: (query: object) => ["analytics", "schedules", "list", query] as const,
  schedule: (id: string) => ["analytics", "schedules", "one", id] as const,
  runs: (id: string) => ["analytics", "schedules", "runs", id] as const,
};

/** The reporting store reads every branch the person may see; no branch header is sent. */
export const ALL_BRANCHES = { branchId: null } as const;

/** BIZ-02: one question to the reporting store. `enabled` false while the form has a problem. */
export function useAnalyticsQuery(body: object, enabled: boolean) {
  return useQuery({
    queryKey: analyticsKeys.query(body),
    queryFn: () => api.post<AnalyticsResultDto>("/analytics/query", body, ALL_BRANCHES),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useAnalyticsExport() {
  return useMutation({
    mutationFn: (body: object) =>
      api.download("/analytics/query/export", "analytics.xlsx", { ...ALL_BRANCHES, body }, "POST"),
    onSuccess: ({ blob, fileName }) => saveBlob(fileName, blob),
  });
}

export function useAnalyticsStatus() {
  return useQuery({
    queryKey: analyticsKeys.status,
    queryFn: () => api.get<AnalyticsStatusDto>("/analytics/status", ALL_BRANCHES),
  });
}

export function useAnalyticsRefresh() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (range: { from: string; to: string }) =>
      api.post<AnalyticsRefreshResultDto>("/analytics/refresh", range, ALL_BRANCHES),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: analyticsKeys.all }),
  });
}

export function useSchedule(id: string) {
  return useQuery({
    queryKey: analyticsKeys.schedule(id),
    queryFn: () =>
      api.get<AnalyticsScheduleDto>(`/analytics/schedules/${encodeURIComponent(id)}`, ALL_BRANCHES),
    enabled: id !== "",
  });
}

export function useScheduleRuns(id: string) {
  return useQuery({
    queryKey: analyticsKeys.runs(id),
    queryFn: () =>
      api.get<AnalyticsScheduleRunDto[]>(
        `/analytics/schedules/${encodeURIComponent(id)}/runs`,
        ALL_BRANCHES,
      ),
  });
}

/** Every schedule write: lists, the schedule itself and its runs change together. */
export function useScheduleMutation() {
  const queryClient = useQueryClient();
  const done = () =>
    queryClient.invalidateQueries({ queryKey: [...analyticsKeys.all, "schedules"] });
  const create = useMutation({
    mutationFn: (body: object) =>
      api.post<AnalyticsScheduleDto>("/analytics/schedules", body, ALL_BRANCHES),
    onSuccess: done,
  });
  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: object }) =>
      api.patch<AnalyticsScheduleDto>(`/analytics/schedules/${id}`, body, ALL_BRANCHES),
    onSuccess: done,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete<unknown>(`/analytics/schedules/${id}`, ALL_BRANCHES),
    onSuccess: done,
  });
  const send = useMutation({
    mutationFn: (id: string) =>
      api.post<AnalyticsSendResultDto>(`/analytics/schedules/${id}/send`, {}, ALL_BRANCHES),
    onSuccess: done,
  });
  return { create, update, remove, send };
}
