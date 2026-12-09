import type { LegalEntityDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export const legalEntityKeys = {
  all: ["legal-entities"] as const,
};

/** ORG-13: the companies the branches trade under; the main one is the business profile. */
export function useLegalEntities(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: legalEntityKeys.all,
    queryFn: () => api.get<LegalEntityDto[]>("/legal-entities"),
    staleTime: 60_000,
    enabled: options.enabled ?? true,
  });
}
