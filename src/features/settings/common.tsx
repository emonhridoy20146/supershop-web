"use client";

import { ERROR_HTTP_STATUS, type BranchDto, type RoleListItemDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";
import { queryKeys } from "@/lib/query";
import { fetchAllPages } from "./api";

export const STATUS_FILTER_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "all", label: "Any status" },
] as const;

/** Every branch (for pickers and filters), in code order. */
export function useAllBranches(status: "active" | "all" = "all") {
  return useQuery({
    queryKey: queryKeys.branches({ every: status }),
    queryFn: () => fetchAllPages<BranchDto>("/branches", { status, sort: "code" }),
    staleTime: 60_000,
  });
}

/** Every role (for pickers and filters), by name. `enabled` false skips it (no `role.view`). */
export function useEveryRole(status: "active" | "all" = "active", enabled = true) {
  return useQuery({
    queryKey: queryKeys.roles({ every: status }),
    queryFn: () => fetchAllPages<RoleListItemDto>("/roles", { status, sort: "name" }),
    staleTime: 60_000,
    enabled,
  });
}

/** Someone else saved the record after this screen loaded it (409 STALE, 04 §6). */
export function isStale(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status === ERROR_HTTP_STATUS.CONFLICT &&
    error.reason === "STALE"
  );
}

/** API field errors by path, the first message for each. */
export function fieldErrorsOf(failure: unknown): Record<string, string> {
  if (!(failure instanceof ApiError)) return {};
  return failure.fieldErrors.reduce<Record<string, string>>(
    (fields, issue) => (issue.path in fields ? fields : { ...fields, [issue.path]: issue.message }),
    {},
  );
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}
