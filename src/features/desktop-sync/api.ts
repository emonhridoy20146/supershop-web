"use client";

import type {
  RegistrationCodeBody,
  RevokeTerminalKeyBody,
  SyncFlagDto,
  SyncPushDto,
  TerminalRegistrationCodeDto,
  TerminalSyncDto,
  UnsentExportBody,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { queryKeys } from "@/lib/query";
import { desktopSyncKeys } from "./model";

/** Rules that the counter's state decides (docs/08 §7, D-252). */
export const TERMINAL_RULES = {
  hasUnsent: "TERMINAL_HAS_UNSENT",
  notDesktop: "TERMINAL_NOT_DESKTOP",
  inactive: "TERMINAL_INACTIVE",
} as const;

/** Every desktop counter the user can see with its sync state; refreshed every minute. */
export function useDesktopCounters(branchId: string, enabled = true) {
  const query = { branchId };
  return useQuery({
    queryKey: desktopSyncKeys.counters(query),
    queryFn: () =>
      api.get<TerminalSyncDto[]>("/desktop-terminals", {
        query: branchId ? { branchId } : undefined,
      }),
    enabled,
    refetchInterval: 60_000,
    placeholderData: (previous) => previous,
  });
}

function useRefresh() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all(
      [desktopSyncKeys.countersAll, desktopSyncKeys.flagsAll, queryKeys.terminals()].map(
        (queryKey) => queryClient.invalidateQueries({ queryKey }),
      ),
    );
}

export function useIssueRegistrationCode() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ terminalId, body }: { terminalId: string; body: RegistrationCodeBody }) =>
      api.post<TerminalRegistrationCodeDto>(
        `/desktop-terminals/${terminalId}/registration-code`,
        body,
      ),
    onSuccess: refresh,
  });
}

export function useRevokeKey() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ terminalId, body }: { terminalId: string; body: RevokeTerminalKeyBody }) =>
      api.post<{ revoked: boolean }>(`/desktop-terminals/${terminalId}/revoke-key`, body),
    onSuccess: refresh,
  });
}

export function useUploadExport() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (body: UnsentExportBody) =>
      api.post<SyncPushDto>("/desktop-terminals/exports", body),
    onSuccess: refresh,
  });
}

export const useSyncFlag = (id: string) =>
  useQuery({
    queryKey: desktopSyncKeys.flag(id),
    queryFn: () => api.get<SyncFlagDto>(`/sync-flags/${id}`),
  });

/** One flag, or many at once (`POST /sync-flags/resolve`), with the same note. */
export function useResolveFlags() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ ids, note }: { ids: readonly string[]; note: string }) =>
      ids.length === 1 && ids[0]
        ? api.post<SyncFlagDto>(`/sync-flags/${ids[0]}/resolve`, { note }).then((flag) => [flag])
        : api.post<SyncFlagDto[]>("/sync-flags/resolve", { ids, note }),
    onSuccess: refresh,
  });
}
