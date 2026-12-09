import { MutationCache, QueryClient } from "@tanstack/react-query";
import { ApiError } from "./api";

/**
 * Data cache defaults (docs/05-design-system.md §1: show cached data instead of spinners).
 * Client errors (4xx) are never retried; network and server errors are retried twice.
 */
export function createQueryClient(): QueryClient {
  // Every change the API accepts writes an audit row (06 §9), so activity timelines and the audit
  // log are refreshed after any successful mutation instead of each hook remembering to do it.
  const mutationCache = new MutationCache({
    onSuccess: () => client.invalidateQueries({ queryKey: ["audit"] }),
  });
  const client: QueryClient = new QueryClient({
    mutationCache,
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        retry: (failures, error) => {
          if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
          return failures < 2;
        },
      },
      mutations: { retry: false },
    },
  });
  return client;
}

/** Query keys in one place so mutations can invalidate exactly what they change. */
export const queryKeys = {
  me: ["auth", "me"] as const,
  sessions: ["auth", "sessions"] as const,
  trustedDevices: ["auth", "trusted-devices"] as const,
  masterDataTables: ["data-exports", "master", "tables"] as const,
  systemHealth: ["system", "health"] as const,
  secondFactor: ["auth", "second-factor"] as const,
  business: ["business"] as const,
  branches: (query?: object) => (query ? (["branches", query] as const) : (["branches"] as const)),
  branch: (id: string) => ["branches", "detail", id] as const,
  regions: (query?: object) => (query ? (["regions", query] as const) : (["regions"] as const)),
  region: (id: string) => ["regions", "detail", id] as const,
  terminals: (query?: object) =>
    query ? (["terminals", query] as const) : (["terminals"] as const),
  users: (query?: object) => (query ? (["users", query] as const) : (["users"] as const)),
  user: (id: string) => ["users", "detail", id] as const,
  userSessions: (id: string) => ["users", "sessions", id] as const,
  roles: (query?: object) => (query ? (["roles", query] as const) : (["roles"] as const)),
  role: (id: string) => ["roles", "detail", id] as const,
  audit: (query?: object) => (query ? (["audit", query] as const) : (["audit"] as const)),
  auditEntry: (id: string) => ["audit", "detail", id] as const,
  settings: (branchId?: string) => ["settings", branchId ?? "global"] as const,
  numberSeries: (branchId?: string) => ["number-series", branchId ?? "all"] as const,
  categories: (query?: object) =>
    query ? (["categories", query] as const) : (["categories"] as const),
  brands: (query?: object) => (query ? (["brands", query] as const) : (["brands"] as const)),
  units: (query?: object) => (query ? (["units", query] as const) : (["units"] as const)),
  products: (query?: object) => (query ? (["products", query] as const) : (["products"] as const)),
  product: (id: string) => ["products", "detail", id] as const,
  variantBranch: (variantId: string, branchId: string) =>
    ["products", "variant-branch", variantId, branchId] as const,
  suppliers: (query?: object) =>
    query ? (["suppliers", query] as const) : (["suppliers"] as const),
  supplier: (id: string) => ["suppliers", "detail", id] as const,
  supplierProducts: (id: string, query?: object) =>
    query
      ? (["suppliers", "products", id, query] as const)
      : (["suppliers", "products", id] as const),
  supplierLedger: (id: string, query?: object) =>
    query ? (["suppliers", "ledger", id, query] as const) : (["suppliers", "ledger", id] as const),
  savedViews: (screen: string) => ["saved-views", screen] as const,
  search: (q: string) => ["search", q] as const,
};
