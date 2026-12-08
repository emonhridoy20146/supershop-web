"use client";

import type {
  LabelScaleDto,
  LabelScaleFeedDto,
  ScaleDto,
  ScalePluAttributesDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchAllPages } from "@/features/settings/api";
import { api } from "@/lib/api";
import { saveBlob } from "@/lib/download";

const ROOT = ["label-scales"] as const;

export const scaleKeys = {
  all: ROOT,
  list: [...ROOT, "list"] as const,
  scale: (id: string) => [...ROOT, "one", id] as const,
  plus: (id: string) => [...ROOT, "plus", id] as const,
  loads: (id: string) => [...ROOT, "loads", id] as const,
  details: (variantId: string) => [...ROOT, "plu-details", variantId] as const,
  weighing: (branchId: string) => [...ROOT, "weighing", branchId] as const,
};

export const useLabelScale = (id: string) =>
  useQuery({
    queryKey: scaleKeys.scale(id),
    queryFn: () => api.get<LabelScaleDto>(`/label-scales/${id}`),
  });

/** The whole PLU list the scale should hold now; refused (422) while the scale is blocked. */
export const useScalePlus = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: scaleKeys.plus(id),
    queryFn: () => api.get<LabelScaleFeedDto>(`/label-scales/${id}/plus`),
    enabled,
    retry: false,
  });

/** The branch's weighing scales in use (CMP-03), to link a label scale to its verification. */
export const useWeighingScales = (branchId: string, enabled: boolean) =>
  useQuery({
    queryKey: scaleKeys.weighing(branchId),
    queryFn: () =>
      fetchAllPages<ScaleDto>("/compliance/scales", { branchId, active: "true", sort: "serialNo" }),
    enabled,
  });

export const usePluDetails = (variantId: string) =>
  useQuery({
    queryKey: scaleKeys.details(variantId),
    queryFn: () => api.get<ScalePluAttributesDto>(`/label-scales/plu-details/${variantId}`),
  });

/** Every write changes a scale's state, its list or its loads: refresh them all. */
export function useScaleMutation<T>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "patch" | "put"; path: string; body: unknown }) =>
      api[input.method]<T>(input.path, input.body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: scaleKeys.all }),
  });
}

/** The PLU file a scale's own software imports (CSV, prices in taka). */
export async function downloadPluFile(scale: Pick<LabelScaleDto, "id" | "code">): Promise<void> {
  const { blob, fileName } = await api.download(
    `/label-scales/${scale.id}/plus`,
    `scale-${scale.code}-plu.csv`,
    { query: { format: "csv" } },
  );
  saveBlob(fileName, blob);
}
