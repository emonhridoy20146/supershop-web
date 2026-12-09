import { api, type Query } from "@/lib/api";

const PAGE_SIZE = 100;
/** The same ceiling as `fetchAllPages`: never more than 100 pages. */
const MAX_ROWS = 100 * PAGE_SIZE;

/**
 * The first `maxRows` rows of a list, 100 at a time, and how many rows the list has in all, so a
 * screen that can use only some of them asks for no more and can say what it left out.
 */
export async function fetchFirstRows<T>(
  path: string,
  query: Query,
  maxRows: number,
): Promise<{ rows: T[]; total: number }> {
  const limit = Math.min(maxRows, MAX_ROWS);
  const rows: T[] = [];
  let total = 0;
  for (let page = 1; rows.length < limit; page += 1) {
    const result = await api.list<T>(path, { query: { ...query, page, pageSize: PAGE_SIZE } });
    total = result.meta.total;
    rows.push(...result.data);
    if (rows.length >= total || result.data.length === 0) break;
  }
  return { rows: rows.slice(0, limit), total };
}
