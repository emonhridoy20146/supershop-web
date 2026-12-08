"use client";

import type { QueryKey } from "@tanstack/react-query";
import type { VisibilityState } from "@tanstack/react-table";
import { useState } from "react";
import { SavedViewsMenu } from "@/components/data-table/saved-views";
import { useListState } from "@/components/data-table/use-list-state";
import type { Query } from "@/lib/api";
import { fetchAllPages, useList } from "./api";

/**
 * Everything a standard list screen shares: URL state, the page query, saved views, column
 * visibility and CSV export of every matching row.
 */
export function useListScreen<T>(options: {
  screen: string;
  path: string;
  queryKey: (query: Query) => QueryKey;
  sort: string;
  filters?: Record<string, string>;
  /** Refresh while open, for live queues (milliseconds). */
  refetchInterval?: number;
  /** Sent with every request but not a filter the user changes (e.g. the screen's branch). */
  fixedQuery?: Record<string, string>;
  /**
   * The fields this list sorts by, when another list shares the page's address (two tables in
   * tabs): a sort meant for the other falls back to this list's own.
   */
  sortFields?: readonly string[];
}) {
  const list = useListState({ sort: options.sort, filters: options.filters });
  const [hiddenColumns, setHiddenColumns] = useState<VisibilityState>({});
  const sort = sortOf(list.state.sort, options.sort, options.sortFields);
  const query = { ...list.query, sort, ...options.fixedQuery };
  const result = useList<T>(options.queryKey, options.path, query, true, options.refetchInterval);
  const { state, update, defaults } = list;

  const activeCount = Object.entries(state.filters).filter(
    ([key, value]) => value !== defaults.filters[key],
  ).length;

  const savedViews = (
    <SavedViewsMenu
      screen={options.screen}
      current={{ query: list.query, hiddenColumns }}
      onApply={(view) => {
        update({ q: "", sort: defaults.sort, ...defaults.filters, ...view.query, page: 1 });
        setHiddenColumns(view.hiddenColumns);
      }}
    />
  );

  const tableProps = {
    screen: options.screen,
    rows: result.data?.data,
    total: result.data?.meta.total,
    loading: result.isPending,
    error: result.error,
    onRetry: () => void result.refetch(),
    page: state.page,
    pageSize: state.pageSize,
    sort,
    onPageChange: (page: number) => update({ page }),
    onPageSizeChange: (pageSize: number) => update({ pageSize }),
    onSortChange: (sort: string) => update({ sort }),
    hiddenColumns,
    onHiddenColumnsChange: setHiddenColumns,
    exportRows: () =>
      fetchAllPages<T>(options.path, { ...query, page: undefined, pageSize: undefined }),
  };

  return {
    state,
    update,
    defaults,
    result,
    savedViews,
    tableProps,
    activeCount,
    clearFilters: () => update({ ...defaults.filters, q: "" }),
    filtered: activeCount > 0 || state.q !== "",
  };
}

/** The list's sort, unless it names a field the list does not sort by. */
export function sortOf(
  sort: string,
  fallback: string,
  fields: readonly string[] | undefined,
): string {
  if (!fields) return sort;
  const field = sort.startsWith("-") ? sort.slice(1) : sort;
  return fields.includes(field) ? sort : fallback;
}
