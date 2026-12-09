import { beforeEach, describe, expect, it, vi } from "vitest";

const list = vi.fn();
vi.mock("@/lib/api", () => ({ api: { list: (...args: unknown[]) => list(...args) } }));

const { fetchFirstRows } = await import("./fetch-rows");

/** A list of `total` numbered rows, served 100 a page as the API does. */
function serve(total: number) {
  list.mockImplementation(async (_path: string, options: { query: { page: number } }) => {
    const start = (options.query.page - 1) * 100;
    const data = Array.from(
      { length: Math.max(0, Math.min(100, total - start)) },
      (_, i) => start + i,
    );
    return { data, meta: { total } };
  });
}

describe("fetchFirstRows", () => {
  beforeEach(() => {
    list.mockReset();
  });

  it("asks only for the pages it needs and reports the full total", async () => {
    serve(1250);
    const { rows, total } = await fetchFirstRows<number>("/bins", {}, 500);
    expect(rows).toHaveLength(500);
    expect(rows.at(-1)).toBe(499);
    expect(total).toBe(1250);
    expect(list).toHaveBeenCalledTimes(5);
  });

  it("stops at the end of a shorter list", async () => {
    serve(130);
    const { rows, total } = await fetchFirstRows<number>("/bins", {}, 500);
    expect(rows).toHaveLength(130);
    expect(total).toBe(130);
    expect(list).toHaveBeenCalledTimes(2);
  });

  it("cuts a page that runs past the limit", async () => {
    serve(1000);
    const { rows } = await fetchFirstRows<number>("/bins", {}, 150);
    expect(rows).toHaveLength(150);
    expect(list).toHaveBeenCalledTimes(2);
  });
});
