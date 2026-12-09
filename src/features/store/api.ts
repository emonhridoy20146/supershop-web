"use client";

import type {
  StoreHomeDto,
  StoreAccountDto,
  StoreBannerDto,
  StoreInfoDto,
  StoreBranchDto,
  StoreCartDto,
  StoreCategoryDto,
  StoreOrderDto,
  StoreProductCardDto,
  StoreProductDto,
  StoreQuoteDto,
  StoreSlotDto,
  StoreSponsoredItemDto,
  StoreTierDto,
  SponsoredSlot,
  StoreZoneDto,
  SubstitutionPreference,
} from "@supershop/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { trackingInterval } from "./model";

/** Store requests never carry a back-office branch header: the branch is in the query. */
export const NO_BRANCH = { branchId: null } as const;

export const storeKeys = {
  all: ["store"] as const,
  branches: ["store", "branches"] as const,
  categories: ["store", "categories"] as const,
  products: (query: object) => ["store", "products", query] as const,
  product: (slug: string, branchId: string) => ["store", "product", slug, branchId] as const,
  cart: ["store", "cart"] as const,
  zones: (branchId: string) => ["store", "zones", branchId] as const,
  slots: (branchId: string) => ["store", "slots", branchId] as const,
  quote: (body: object) => ["store", "quote", body] as const,
  order: (id: string) => ["store", "order", id] as const,
};

export function useStoreBranches() {
  return useQuery({
    queryKey: storeKeys.branches,
    queryFn: () => api.get<StoreBranchDto[]>("/store/branches", NO_BRANCH),
    staleTime: 5 * 60_000,
  });
}

/** The shop's public name, logo and contact details. */
export function useStoreInfo() {
  return useQuery({
    queryKey: ["store", "info"] as const,
    queryFn: () => api.get<StoreInfoDto>("/store/info", NO_BRANCH),
    staleTime: 10 * 60_000,
  });
}

/** ONL-13: the banners shown now on the storefront home. */
export function useStoreBanners() {
  return useQuery({
    queryKey: ["store", "banners"] as const,
    queryFn: () =>
      api.get<StoreBannerDto[]>("/store/banners", {
        ...NO_BRANCH,
        query: { placement: "store_home" },
      }),
    staleTime: 5 * 60_000,
  });
}

/**
 * ONL-16 (D-172): the home page's rows — buy again and picked for you for a signed-in customer,
 * then popular at this shop and featured. Empty rows are left out by the API.
 */
export function useStoreHome(branchId: string | null, signedIn: boolean) {
  return useQuery({
    queryKey: ["store", "home", branchId ?? "", signedIn] as const,
    queryFn: () =>
      api.get<StoreHomeDto>(signedIn ? "/store/home/for-me" : "/store/home", {
        ...NO_BRANCH,
        query: { branchId },
      }),
    enabled: branchId !== null,
    staleTime: 5 * 60_000,
  });
}

/** ONL-16 (D-172): products often bought with this one at the branch. */
export function useStoreRecommendations(branchId: string | null, productId: string) {
  return useQuery({
    queryKey: ["store", "recommendations", branchId ?? "", productId] as const,
    queryFn: () =>
      api.get<StoreProductCardDto[]>("/store/recommendations", {
        ...NO_BRANCH,
        query: { branchId, productId },
      }),
    enabled: branchId !== null,
    staleTime: 5 * 60_000,
  });
}

/** MKT-01: the shop's membership levels, for its public membership page. */
export function useStoreTiers() {
  return useQuery({
    queryKey: ["store", "tiers"] as const,
    queryFn: () => api.get<StoreTierDto[]>("/store/tiers", NO_BRANCH),
  });
}

/** The signed-in customer's points and credit (ONL-11). */
export function useStoreAccount(enabled: boolean) {
  return useQuery({
    queryKey: ["store", "account"] as const,
    queryFn: () => api.get<StoreAccountDto>("/store/account", NO_BRANCH),
    enabled,
  });
}

export function useStoreCategories() {
  return useQuery({
    queryKey: storeKeys.categories,
    queryFn: () => api.get<StoreCategoryDto[]>("/store/catalog/categories", NO_BRANCH),
    staleTime: 5 * 60_000,
  });
}

export interface ProductQuery {
  readonly branchId: string;
  readonly categoryId?: string | undefined;
  readonly q?: string | undefined;
  readonly sort: string;
  readonly page: number;
}

export const STORE_PAGE_SIZE = 24;

export function useStoreProducts(query: ProductQuery | null) {
  return useQuery({
    queryKey: storeKeys.products(query ?? {}),
    queryFn: () =>
      api.list<StoreProductCardDto>("/store/catalog/products", {
        ...NO_BRANCH,
        query: {
          branchId: query?.branchId,
          categoryId: query?.categoryId,
          q: query?.q || undefined,
          sort: query?.sort,
          page: query?.page,
          pageSize: STORE_PAGE_SIZE,
        },
      }),
    enabled: query !== null,
    placeholderData: keepPreviousData,
  });
}

export function useStoreProduct(slug: string, branchId: string | null) {
  return useQuery({
    queryKey: storeKeys.product(slug, branchId ?? ""),
    queryFn: () =>
      api.get<StoreProductDto>(`/store/catalog/products/${encodeURIComponent(slug)}`, {
        ...NO_BRANCH,
        query: { branchId: branchId ?? undefined },
      }),
    enabled: branchId !== null,
  });
}

export function useStoreZones(branchId: string | null) {
  return useQuery({
    queryKey: storeKeys.zones(branchId ?? ""),
    queryFn: () => api.get<StoreZoneDto[]>("/store/zones", { ...NO_BRANCH, query: { branchId } }),
    enabled: branchId !== null,
  });
}

export function useStoreSlots(branchId: string | null) {
  return useQuery({
    queryKey: storeKeys.slots(branchId ?? ""),
    queryFn: () => api.get<StoreSlotDto[]>("/store/slots", { ...NO_BRANCH, query: { branchId } }),
    enabled: branchId !== null,
    refetchInterval: 60_000,
  });
}

export function useStoreOrder(id: string) {
  return useQuery({
    queryKey: storeKeys.order(id),
    queryFn: () => api.get<StoreOrderDto>(`/store/orders/${encodeURIComponent(id)}`, NO_BRANCH),
    // ONL-15: every 30 s while the rider is on the way, slowly before, not at all once over.
    refetchInterval: (query) =>
      query.state.data ? trackingInterval(query.state.data.status) : false,
  });
}

/** The customer's own orders, newest first. */
export function useMyOrders(page: number, enabled: boolean) {
  return useQuery({
    queryKey: ["store", "my-orders", page] as const,
    queryFn: () =>
      api.list<StoreOrderDto>("/store/orders", { ...NO_BRANCH, query: { page, pageSize: 10 } }),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export interface SponsoredQuery {
  readonly branchId: string;
  readonly slot: SponsoredSlot;
  readonly categoryId?: string;
  readonly q?: string;
}

/**
 * ADS-01 (D-224): the sponsored products of a page. The server counts a view each time it serves
 * them, so they are fetched once per visit to the page: never again on focus, reconnect or a
 * retry, and dropped when the page goes so the next visit is a new view.
 */
export function useStoreSponsored(query: SponsoredQuery | null) {
  return useQuery({
    queryKey: ["store", "sponsored", query ?? {}] as const,
    queryFn: () =>
      api.get<StoreSponsoredItemDto[]>("/store/sponsored", {
        ...NO_BRANCH,
        query: {
          branchId: query?.branchId,
          slot: query?.slot,
          categoryId: query?.categoryId,
          q: query?.q,
        },
      }),
    enabled: query !== null,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export const storeApi = {
  cancelOrder: (id: string) =>
    api.post<StoreOrderDto>(`/store/orders/${encodeURIComponent(id)}/cancel`, {}, NO_BRANCH),
  reorder: (id: string) =>
    api.post<StoreCartDto>(`/store/orders/${encodeURIComponent(id)}/reorder`, {}, NO_BRANCH),
  cart: () => api.get<StoreCartDto>("/store/cart", NO_BRANCH),
  putCart: (
    branchId: string,
    lines: readonly {
      variantId: string;
      qtyMilli: number;
      substitution?: SubstitutionPreference;
    }[],
  ) => api.put<StoreCartDto>("/store/cart", { branchId, lines }, NO_BRANCH),
  quote: (body: object) => api.post<StoreQuoteDto>("/store/checkout/quote", body, NO_BRANCH),
  checkout: (body: object) => api.post<StoreOrderDto>("/store/checkout", body, NO_BRANCH),
  /** ADS-01 (D-224): a tap on a sponsored product, against the view it was served with. */
  adTap: (impressionId: string, occurredAt: string) =>
    api.post<unknown>("/store/ad-clicks", { clicks: [{ impressionId, occurredAt }] }, NO_BRANCH),
};
