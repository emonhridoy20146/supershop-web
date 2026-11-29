"use client";

import type {
  BrandDto,
  CatalogSearchResultDto,
  ProductListItemDto,
  PromotionTargetType,
} from "@supershop/shared";
import { X } from "lucide-react";
import { useState } from "react";
import { EntityPicker } from "@/components/entity-picker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAllCategories } from "@/features/catalog/api";
import { searchResultName } from "@/features/inventory/line-items";
import { SelectControl } from "@/features/settings/form-controls";
import { searchCatalog } from "@/features/suppliers/api";
import { api } from "@/lib/api";
import type { TargetRef } from "./promotion-model";

export const TARGET_LABELS: Readonly<Record<PromotionTargetType, string>> = {
  variant: "SKU",
  product: "Product",
  category: "Category",
  brand: "Brand",
};

/** Picks one SKU, product, category or brand (or only SKUs when `variantsOnly`). */
export function TargetPicker({
  id,
  onPick,
  variantsOnly,
  disabled,
  placeholder,
}: {
  id: string;
  onPick: (target: TargetRef) => void;
  variantsOnly?: boolean;
  disabled?: boolean;
  placeholder?: string;
}) {
  const [type, setType] = useState<PromotionTargetType>(variantsOnly ? "variant" : "product");
  const categories = useAllCategories("active");
  const search = async (q: string): Promise<TargetRef[]> => {
    if (type === "variant")
      return (await searchCatalog(q)).map((result: CatalogSearchResultDto) => ({
        type: "variant",
        id: result.variantId,
        name: `${searchResultName(result)} (${result.sku})`,
      }));
    if (type === "product")
      return (
        await api.list<ProductListItemDto>("/products", {
          query: { q, pageSize: 20, status: "active" },
        })
      ).data.map((product) => ({ type: "product", id: product.id, name: product.name }));
    if (type === "brand")
      return (
        await api.list<BrandDto>("/brands", { query: { q, pageSize: 20, status: "active" } })
      ).data.map((brand) => ({ type: "brand", id: brand.id, name: brand.name }));
    const needle = q.trim().toLowerCase();
    return (categories.data ?? [])
      .filter((category) => category.path.join(" › ").toLowerCase().includes(needle))
      .slice(0, 30)
      .map((category) => ({ type: "category", id: category.id, name: category.path.join(" › ") }));
  };
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      {variantsOnly ? null : (
        <div className="sm:w-36">
          <SelectControl
            id={`${id}-type`}
            ariaLabel="What to add"
            value={type}
            onChange={(value) => setType(value as PromotionTargetType)}
            placeholder="Kind"
            options={(Object.keys(TARGET_LABELS) as PromotionTargetType[]).map((value) => ({
              value,
              label: TARGET_LABELS[value],
            }))}
            disabled={disabled}
          />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <EntityPicker<TargetRef>
          id={id}
          value={null}
          onChange={(value) => (value ? onPick(value) : undefined)}
          search={search}
          getKey={(value) => `${value.type}:${value.id}`}
          renderOption={(value) => <span className="truncate">{value.name}</span>}
          renderValue={(value) => value.name}
          placeholder={placeholder ?? `Search ${TARGET_LABELS[type].toLowerCase()}s`}
          queryKey={["promotion-targets", type]}
          disabled={disabled}
        />
      </div>
    </div>
  );
}

/** Chosen targets as removable chips. */
export function TargetList({
  label,
  targets,
  onChange,
  disabled,
}: {
  label: string;
  targets: readonly TargetRef[];
  onChange: (targets: TargetRef[]) => void;
  disabled?: boolean;
}) {
  if (targets.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label={label}>
      {targets.map((target) => (
        <li
          key={`${target.type}:${target.id}`}
          className="flex max-w-full items-center gap-1.5 rounded-md border bg-card py-1 pr-1 pl-2 text-sm"
        >
          <Badge tone="neutral">{TARGET_LABELS[target.type]}</Badge>
          <span className="truncate">{target.name}</span>
          <Button
            variant="ghost"
            size="icon"
            className="size-7 sm:size-7"
            aria-label={`Remove ${target.name}`}
            disabled={disabled}
            onClick={() =>
              onChange(
                targets.filter((entry) => !(entry.type === target.type && entry.id === target.id)),
              )
            }
          >
            <X aria-hidden />
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** Adds a target unless it is already listed. */
export function withTarget(targets: readonly TargetRef[], target: TargetRef): TargetRef[] {
  return targets.some((entry) => entry.type === target.type && entry.id === target.id)
    ? [...targets]
    : [...targets, target];
}
