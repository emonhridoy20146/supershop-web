"use client";

import type { OrderScheduleDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ScheduleAction } from "./model";

/** The storefront's calls carry no branch header: the customer is not staff of one. */
const NO_BRANCH = { branchId: null } as const;

export const scheduleKeys = {
  mine: ["store", "schedules"] as const,
  myOne: (id: string) => ["store", "schedules", id] as const,
  staff: ["order-schedules"] as const,
  staffOne: (id: string) => ["order-schedules", "one", id] as const,
};

/** ONL-17: the signed-in customer's scheduled and recurring orders. */
export function useMySchedules(enabled: boolean) {
  return useQuery({
    queryKey: scheduleKeys.mine,
    queryFn: () => api.get<OrderScheduleDto[]>("/store/schedules", NO_BRANCH),
    enabled,
  });
}

export function useMySchedule(id: string) {
  return useQuery({
    queryKey: scheduleKeys.myOne(id),
    queryFn: () =>
      api.get<OrderScheduleDto>(`/store/schedules/${encodeURIComponent(id)}`, NO_BRANCH),
  });
}

/** Creating, changing and acting on the customer's own schedules; every list refreshes. */
export function useMyScheduleMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: {
      method: "post" | "patch";
      path: string;
      body: unknown;
    }): Promise<OrderScheduleDto> =>
      request.method === "post"
        ? api.post<OrderScheduleDto>(request.path, request.body, NO_BRANCH)
        : api.patch<OrderScheduleDto>(request.path, request.body, NO_BRANCH),
    onSuccess: (schedule) => {
      queryClient.setQueryData(scheduleKeys.myOne(schedule.id), schedule);
      return queryClient.invalidateQueries({ queryKey: scheduleKeys.mine, exact: true });
    },
  });
}

export const myActionPath = (id: string, action: ScheduleAction) =>
  `/store/schedules/${encodeURIComponent(id)}/${action}`;

/** ONL-17: one schedule as staff see it. */
export function useStaffSchedule(id: string) {
  return useQuery({
    queryKey: scheduleKeys.staffOne(id),
    queryFn: () => api.get<OrderScheduleDto>(`/order-schedules/${encodeURIComponent(id)}`),
  });
}

/** Staff pause, resume, skip or stop a customer's schedule, always with a reason (audited). */
export function useStaffScheduleAction(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ action, reason }: { action: ScheduleAction; reason: string }) =>
      api.post<OrderScheduleDto>(`/order-schedules/${encodeURIComponent(id)}/${action}`, {
        reason,
      }),
    onSuccess: (schedule) => {
      queryClient.setQueryData(scheduleKeys.staffOne(id), schedule);
      return queryClient.invalidateQueries({
        predicate: (query) =>
          query.queryKey[0] === "order-schedules" ||
          query.queryKey[0] === "audit" ||
          query.queryKey[0] === "activity",
      });
    },
  });
}
