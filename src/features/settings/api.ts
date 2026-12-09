"use client";

import type {
  AuditEntryDto,
  AuditVerificationDto,
  BranchDto,
  BusinessDto,
  CreateUserResultDto,
  FileDto,
  NumberSeriesDto,
  PasswordResetResultDto,
  RoleDto,
  RoleListItemDto,
  SessionDto,
  TerminalDto,
  UserDto,
  UserListItemDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { api, type Query } from "@/lib/api";
import { queryKeys } from "@/lib/query";

/** Every list is cached by its query; mutations invalidate the lists and details they change. */
export function useList<T>(
  key: (query: Query) => QueryKey,
  path: string,
  query: Query,
  enabled = true,
  /** Refresh while the screen is open (a live queue), in milliseconds. */
  refetchInterval?: number,
) {
  return useQuery({
    queryKey: key(query),
    queryFn: () => api.list<T>(path, { query }),
    enabled,
    placeholderData: (previous) => previous,
    ...(refetchInterval ? { refetchInterval } : {}),
  });
}

/** All rows of a list across pages (CSV export), 100 at a time. */
export async function fetchAllPages<T>(path: string, query: Query): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1; page <= 100; page += 1) {
    const result = await api.list<T>(path, { query: { ...query, page, pageSize: 100 } });
    rows.push(...result.data);
    if (rows.length >= result.meta.total || result.data.length === 0) break;
  }
  return rows;
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return (...keys: QueryKey[]) =>
    Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
}

// Business ----------------------------------------------------------------------------------
export const useBusiness = () =>
  useQuery({ queryKey: queryKeys.business, queryFn: () => api.get<BusinessDto>("/business") });
export function useUpdateBusiness() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch<BusinessDto>("/business", body),
    onSuccess: () => invalidate(queryKeys.business, queryKeys.me),
  });
}
export function useUpload() {
  return useMutation({
    mutationFn: ({ purpose, file }: { purpose: string; file: File }) => {
      const form = new FormData();
      form.set("purpose", purpose);
      form.set("file", file);
      return api.upload<FileDto>("/files", form);
    },
  });
}

// Branches and terminals --------------------------------------------------------------------
export const useBranch = (id: string) =>
  useQuery({
    queryKey: queryKeys.branch(id),
    queryFn: () => api.get<BranchDto>(`/branches/${id}`),
  });
export function useBranchMutation<TBody>(method: "post" | "patch", path: (body: TBody) => string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: TBody) =>
      method === "post"
        ? api.post<BranchDto>(path(body), body)
        : api.patch<BranchDto>(path(body), body),
    onSuccess: () => invalidate(queryKeys.branches(), queryKeys.me, queryKeys.numberSeries()),
  });
}
export function useBranchAction() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({
      id,
      action,
      reason,
    }: {
      id: string;
      action: "deactivate" | "activate";
      reason?: string;
    }) =>
      api.post<BranchDto>(
        `/branches/${id}/${action}`,
        action === "deactivate" ? { reason } : undefined,
      ),
    onSuccess: () => invalidate(queryKeys.branches(), queryKeys.me),
  });
}
export function useTerminalMutation() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: {
      id: string;
      create?: Record<string, unknown>;
      update?: Record<string, unknown>;
      action?: "deactivate" | "activate";
      reason?: string;
      /** docs/08 §7: deactivate a desktop counter that still reports unsent documents. */
      force?: boolean;
    }) => {
      if (input.create) return api.post<TerminalDto>("/terminals", input.create);
      if (input.update) return api.patch<TerminalDto>(`/terminals/${input.id}`, input.update);
      return api.post<TerminalDto>(
        `/terminals/${input.id}/${input.action ?? "activate"}`,
        input.action === "deactivate"
          ? { reason: input.reason, ...(input.force ? { force: true } : {}) }
          : undefined,
      );
    },
    onSuccess: () =>
      invalidate(queryKeys.terminals(), queryKeys.branches(), queryKeys.numberSeries(), [
        "desktop-terminals",
      ]),
  });
}
export const useNumberSeries = (branchId: string) =>
  useQuery({
    queryKey: queryKeys.numberSeries(branchId),
    queryFn: () => api.get<NumberSeriesDto[]>("/number-series", { query: { branchId } }),
  });
export function useUpdateNumberSeries() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({
      id,
      ...body
    }: {
      id: string;
      prefix?: string;
      nextNumber?: number;
      padding?: number;
      ifUnmodifiedSince?: string;
    }) => api.patch<NumberSeriesDto>(`/number-series/${id}`, body),
    onSuccess: () => invalidate(queryKeys.numberSeries()),
  });
}

// Users -------------------------------------------------------------------------------------
export const useUser = (id: string) =>
  useQuery({ queryKey: queryKeys.user(id), queryFn: () => api.get<UserDto>(`/users/${id}`) });
export const useUserSessions = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: queryKeys.userSessions(id),
    queryFn: () => api.get<SessionDto[]>(`/users/${id}/sessions`),
    enabled,
  });
export function useCreateUser() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => api.post<CreateUserResultDto>("/users", body),
    onSuccess: () => invalidate(queryKeys.users()),
  });
}
export function useUserMutation() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({
      id,
      kind,
      body,
    }: {
      id: string;
      kind:
        | "update"
        | "roles"
        | "branches"
        | "scopes"
        | "deactivate"
        | "activate"
        | "pin"
        | "card"
        | "card-remove";
      body?: Record<string, unknown>;
    }) => {
      if (kind === "update") return api.patch<UserDto>(`/users/${id}`, body);
      if (kind === "roles") return api.put<UserDto>(`/users/${id}/roles`, body);
      if (kind === "branches") return api.put<UserDto>(`/users/${id}/branches`, body);
      // AUTH-11: regions and legal entities granted besides branches.
      if (kind === "scopes") return api.put<UserDto>(`/users/${id}/scopes`, body);
      if (kind === "pin") return api.post<UserDto>(`/users/${id}/pin`, body);
      // AUTH-17: the supervisor card that approves at the counter instead of the PIN.
      if (kind === "card") return api.put<UserDto>(`/users/${id}/supervisor-card`, body);
      if (kind === "card-remove") return api.delete<UserDto>(`/users/${id}/supervisor-card`);
      return api.post<UserDto>(`/users/${id}/${kind}`, body);
    },
    onSuccess: (_user, { id }) =>
      invalidate(
        queryKeys.users(),
        queryKeys.user(id),
        queryKeys.userSessions(id),
        queryKeys.audit(),
      ),
  });
}
export function useResetPassword() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, password }: { id: string; password?: string }) =>
      api.post<PasswordResetResultDto>(`/users/${id}/reset-password`, password ? { password } : {}),
    onSuccess: (_result, { id }) => invalidate(queryKeys.user(id), queryKeys.userSessions(id)),
  });
}
export function useRevokeUserSessions() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.post<{ ended: number }>(`/users/${id}/sessions/revoke-all`),
    onSuccess: (_result, id) => invalidate(queryKeys.userSessions(id)),
  });
}

/** OPS-10 (D-231): clears a lost authenticator; the user's sessions end and they set it up again. */
// Roles -------------------------------------------------------------------------------------
export const useRole = (id: string) =>
  useQuery({ queryKey: queryKeys.role(id), queryFn: () => api.get<RoleDto>(`/roles/${id}`) });
export const useAllRoles = () =>
  useQuery({
    queryKey: queryKeys.roles({ status: "all", pageSize: 100 }),
    queryFn: () => api.list<RoleListItemDto>("/roles", { query: { status: "all", pageSize: 100 } }),
  });
export function useRoleMutation() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({
      id,
      kind,
      body,
    }: {
      id: string;
      kind:
        "create" | "update" | "permissions" | "discountLimits" | "reset" | "archive" | "restore";
      body?: Record<string, unknown>;
    }) => {
      if (kind === "create") return api.post<RoleDto>("/roles", body);
      if (kind === "update") return api.patch<RoleDto>(`/roles/${id}`, body);
      if (kind === "permissions") return api.put<RoleDto>(`/roles/${id}/permissions`, body);
      if (kind === "discountLimits") return api.put<RoleDto>(`/roles/${id}/discount-limits`, body);
      return api.post<RoleDto>(`/roles/${id}/${kind}`);
    },
    onSuccess: (_role, { id }) => invalidate(queryKeys.roles(), queryKeys.role(id), queryKeys.me),
  });
}

// Audit -------------------------------------------------------------------------------------
export function useVerifyAudit() {
  return useMutation({ mutationFn: () => api.post<AuditVerificationDto>("/audit/verify") });
}

export type { AuditEntryDto, BranchDto, RoleListItemDto, TerminalDto, UserListItemDto };
