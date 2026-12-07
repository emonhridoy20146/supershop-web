"use client";

import type {
  EslLabelDto,
  EslLabelContent,
  EslRefreshResultDto,
  EslSummaryDto,
  FixtureDto,
  PlacementDto,
  PlanogramComplianceDto,
  PlanogramDto,
  PlanogramSlotStatus,
  UnplacedItemDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

const ROOT = ["shelf"] as const;

export const shelfKeys = {
  all: ROOT,
  fixtures: [...ROOT, "fixtures"] as const,
  fixture: (id: string) => [...ROOT, "fixtures", id] as const,
  compliance: (query: object) => [...ROOT, "compliance", query] as const,
  unplaced: [...ROOT, "unplaced"] as const,
  placements: (variantId: string, branchId: string | null) =>
    [...ROOT, "placements", variantId, branchId] as const,
  esl: [...ROOT, "esl"] as const,
  eslSummary: (branchId: string | null) => [...ROOT, "esl", "summary", branchId] as const,
};

export const PLANOGRAM = "/inventory/planogram";
export const SHELF_REPORT = `${PLANOGRAM}/report`;
export const UNPLACED = `${PLANOGRAM}/unplaced`;
export const SHELF_LABELS = "/inventory/shelf-labels";

export const useFixture = (id: string) =>
  useQuery({
    queryKey: shelfKeys.fixture(id),
    queryFn: () => api.get<PlanogramDto>(`/planogram/fixtures/${id}`),
  });

export const useCompliance = (
  query: { fixtureId?: string; status?: PlanogramSlotStatus },
  enabled = true,
) =>
  useQuery({
    queryKey: shelfKeys.compliance(query),
    queryFn: () => api.get<PlanogramComplianceDto>("/planogram/compliance", { query }),
    enabled,
  });

const FIXTURE_CHOICES = 100;

/** Fixtures in use at the active branch, for filters. */
export const useFixtureChoices = () =>
  useQuery({
    queryKey: [...shelfKeys.fixtures, "choices"],
    queryFn: () =>
      api.get<FixtureDto[]>("/planogram/fixtures", {
        query: { status: "active", sort: "code", pageSize: FIXTURE_CHOICES },
      }),
  });

export const usePlacements = (variantId: string, branchId: string | null) =>
  useQuery({
    queryKey: shelfKeys.placements(variantId, branchId),
    queryFn: () =>
      api.get<PlacementDto[]>(`/planogram/variants/${variantId}`, {
        query: branchId ? { branchId } : {},
      }),
  });

export const useEslSummary = (branchId: string | null) =>
  useQuery({
    queryKey: shelfKeys.eslSummary(branchId),
    queryFn: () => api.get<EslSummaryDto>("/esl/summary", { query: branchId ? { branchId } : {} }),
  });

/** Every write here changes what the planogram, the report and the labels show. */
export function useShelfMutation<T>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "patch" | "put"; path: string; body: unknown }) =>
      api[input.method]<T>(input.path, input.body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: shelfKeys.all }),
  });
}

export const useEslRefresh = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (branchId: string) => api.post<EslRefreshResultDto>("/esl/refresh", { branchId }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: shelfKeys.esl }),
  });
};

export type { EslLabelContent, EslLabelDto, FixtureDto, UnplacedItemDto };
