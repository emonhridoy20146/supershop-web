"use client";

import { parseAsInteger, parseAsString, useQueryStates } from "nuqs";
import { useCallback, useMemo } from "react";

export interface ListState {
  readonly page: number;
  readonly pageSize: number;
  readonly sort: string;
  readonly q: string;
  readonly filters: Readonly<Record<string, string>>;
}

/**
 * List state kept in the URL (05 §6: URL-synced), so a list can be shared, bookmarked and
 * restored with the back button. Changing a filter or the search returns to page 1.
 */
export function useListState(defaults: {
  sort: string;
  pageSize?: number;
  filters?: Record<string, string>;
}) {
  const filterDefaults = useMemo(() => defaults.filters ?? {}, [defaults.filters]);
  const parsers = useMemo(
    () => ({
      page: parseAsInteger.withDefault(1),
      pageSize: parseAsInteger.withDefault(defaults.pageSize ?? 25),
      sort: parseAsString.withDefault(defaults.sort),
      q: parseAsString.withDefault(""),
      ...Object.fromEntries(
        Object.entries(filterDefaults).map(([key, value]) => [
          key,
          parseAsString.withDefault(value),
        ]),
      ),
    }),
    [defaults.pageSize, defaults.sort, filterDefaults],
  );
  const [raw, setRaw] = useQueryStates(parsers, { history: "replace", clearOnDefault: true });
  const values = raw as Record<string, string | number>;

  const state: ListState = {
    page: Math.max(1, Number(values.page)),
    pageSize: [25, 50, 100].includes(Number(values.pageSize)) ? Number(values.pageSize) : 25,
    sort: String(values.sort),
    q: String(values.q),
    filters: Object.fromEntries(
      Object.keys(filterDefaults).map((key) => [key, String(values[key] ?? "")]),
    ),
  };

  const update = useCallback(
    (
      patch: Partial<
        { page: number; pageSize: number; sort: string; q: string } & Record<
          string,
          string | number
        >
      >,
    ) => {
      const resetsPage = Object.keys(patch).some((key) => key !== "page");
      void setRaw({ ...(resetsPage ? { page: 1 } : {}), ...patch } as never);
    },
    [setRaw],
  );

  /** The query to send to the API list endpoint. */
  const query = useMemo(
    () => ({
      page: state.page,
      pageSize: state.pageSize,
      sort: state.sort,
      q: state.q || undefined,
      ...state.filters,
    }),
    [state.filters, state.page, state.pageSize, state.q, state.sort],
  );

  return { state, update, query, defaults: { sort: defaults.sort, filters: filterDefaults } };
}
