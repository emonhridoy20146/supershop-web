"use client";

import { RECIPE_STATUS_LABELS, type RecipeDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import { RECIPE_TONE } from "./model";

export const productionKeys = {
  all: ["production"] as const,
  list: (kind: string, query: object) => ["production", kind, query] as const,
  one: (kind: string, id: string) => ["production", kind, "one", id] as const,
};

/** Production writes move stock, so stock screens, VAT declarations and the audit refresh too. */
export function useProductionMutation<T = unknown>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "put"; path: string; body: unknown }) =>
      api[input.method]<T>(input.path, input.body),
    onSuccess: () =>
      Promise.all(
        [productionKeys.all, ["inventory"], ["stock"], ["vat"], ["audit"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

export const recipeRoute = (id: string) => `/production/recipes/${id}`;

export function RecipeStatusBadge({ recipe }: { recipe: Pick<RecipeDto, "status" | "version"> }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      <Badge tone={RECIPE_TONE[recipe.status]}>{RECIPE_STATUS_LABELS[recipe.status]}</Badge>
      <Badge tone="neutral">Version {recipe.version}</Badge>
    </span>
  );
}

/** Active recipes, for choosing what to make. */
export function useActiveRecipes() {
  return useQuery({
    queryKey: productionKeys.list("recipes", { status: "active", pageSize: 100 }),
    queryFn: () =>
      api.list<RecipeDto>("/recipes", { query: { status: "active", pageSize: 100, sort: "name" } }),
    staleTime: 60_000,
  });
}
