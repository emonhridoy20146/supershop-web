"use client";

import type {
  BrandDto,
  PromotionFunderDto,
  PromotionFundingSource,
  SupplierListItemDto,
} from "@supershop/shared";
import { api } from "@/lib/api";

/** Pickers for whoever funds a promotion: a supplier, a brand, or a registered bank or wallet. */

export const searchSuppliers = async (q: string) =>
  (
    await api.list<SupplierListItemDto>("/suppliers", {
      query: { q, status: "active", pageSize: 20 },
    })
  ).data.map((supplier) => ({ id: supplier.id, name: supplier.name }));
const searchBrands = async (q: string) =>
  (await api.list<BrandDto>("/brands", { query: { q, status: "active", pageSize: 20 } })).data.map(
    (brand) => ({
      id: brand.id,
      name: brand.name,
    }),
  );

const searchFunders = (kind: "bank" | "mfs") => async (q: string) =>
  (
    await api.list<PromotionFunderDto>("/promotion-funders", {
      query: { q, kind, active: "true", pageSize: 20 },
    })
  ).data.map((funder) => ({ id: funder.id, name: funder.name }));

/** Where the funder of a source is looked up. */
export function funderSearch(source: PromotionFundingSource) {
  if (source === "supplier") return searchSuppliers;
  if (source === "brand") return searchBrands;
  return searchFunders(source === "bank" ? "bank" : "mfs");
}
