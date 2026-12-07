"use client";

import {
  businessDateOf,
  businessDaysBetween,
  formatPercentBp,
  paisa,
  type AnalyticsResultDto,
  type ReportColumnKind,
  type SaleDto,
} from "@supershop/shared";
import { ArrowDownRight, ArrowUpRight, ChevronRight, Compass, Minus, SearchX } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { parseAsString, useQueryStates } from "nuqs";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/misc";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { useFeature } from "@/features/platform/api";
import { useAllCategories } from "@/features/catalog/api";
import { cn } from "@/lib/cn";
import { Money } from "@/components/money";
import { api, type ListResult } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { useAnalyticsQuery } from "./api";
import {
  basketsByBranch,
  basketsQuery,
  changeBp,
  billsQuery,
  drillInto,
  drillUp,
  executiveLevel,
  hasBaskets,
  LEVEL_DIMENSION,
  levelQuery,
  showsBills,
  parseExecutive,
  priorPeriod,
  shareBp,
  totalsQuery,
  trendColumns,
  trendQuery,
  type ExecutiveLevel,
  type ExecutiveState,
  companyOf,
} from "./executive-model";
import { PeriodFields } from "./period-fields";
import { MeasureValue } from "./results";

export const EXECUTIVE = "/analytics/executive";

const STATE = {
  from: parseAsString,
  to: parseAsString,
  branch: parseAsString,
  category: parseAsString,
  product: parseAsString,
};

const LEVEL_ROWS: Readonly<Record<ExecutiveLevel, string>> = {
  company: "Branches",
  branch: "Categories",
  category: "Products",
};

function useExecutiveState() {
  const today = businessDateOf(new Date());
  const [params, setParams] = useQueryStates(STATE, { history: "push" });
  const state = parseExecutive(
    {
      ...(params.from ? { from: params.from } : {}),
      ...(params.to ? { to: params.to } : {}),
      ...(params.branch ? { branch: params.branch } : {}),
      ...(params.category ? { category: params.category } : {}),
      ...(params.product ? { product: params.product } : {}),
    },
    today,
  );
  const setState = (next: ExecutiveState) =>
    void setParams({
      from: next.from,
      to: next.to,
      branch: next.branchId || null,
      category: next.categoryId || null,
      product: next.variantId || null,
    });
  return { state, setState };
}

/** The workspace with the same question, for anything the dashboard does not show. */
function workspaceHref(state: ExecutiveState): string {
  const params = new URLSearchParams({
    dataset: "sales",
    dims: LEVEL_DIMENSION[executiveLevel(state)],
    from: state.from,
    to: state.to,
    ...(state.branchId ? { branches: state.branchId } : {}),
    ...(state.categoryId ? { categories: state.categoryId } : {}),
    ...(state.variantId ? { products: state.variantId } : {}),
  });
  return `/analytics?${params.toString()}`;
}

/** BIZ-08: headline figures, the daily trend and the drill-down from company to product. */
export function ExecutiveDashboard() {
  const router = useRouter();
  const { can, me } = useSession();
  const canSeeCost = can("report.profit");
  const drill = useFeature("web.executiveDrilldown");
  const workspace = useFeature("web.analyticsWorkspace");
  const executive = useExecutiveState();
  // OPS-05: with the drill-down off the dashboard stays at the company level.
  const state = drill ? executive.state : companyOf(executive.state);
  const setState = (next: ExecutiveState) => executive.setState(drill ? next : companyOf(next));
  const categories = useAllCategories("all");
  const branchName = me.branches.find((branch) => branch.id === state.branchId)?.name ?? "Branch";
  const categoryName =
    categories.data?.find((category) => category.id === state.categoryId)?.name ?? "Category";
  const product = useAnalyticsQuery(levelQuery(state, false), showsBills(state));
  const productName =
    product.data?.rows.find((row) => row.keys.product?.id === state.variantId)?.keys.product
      ?.label ?? "Product";
  const path: { level: ExecutiveLevel | "product"; label: string }[] = [
    { level: "company", label: "All branches" },
    ...(state.branchId ? [{ level: "branch" as const, label: branchName }] : []),
    ...(state.categoryId ? [{ level: "category" as const, label: categoryName }] : []),
    ...(state.variantId ? [{ level: "product" as const, label: productName }] : []),
  ];
  return (
    <>
      <PageHeader
        title="Executive dashboard"
        description="The business at a glance against the period before. Choose a branch, a category, then a product to reach the bills behind a figure."
        actions={
          workspace
            ? [
                {
                  label: "Open in the workspace",
                  icon: Compass,
                  onSelect: () => router.push(workspaceHref(state)),
                },
              ]
            : []
        }
      />
      <div className="flex flex-col gap-4">
        <PeriodFields
          from={state.from}
          to={state.to}
          stock={false}
          onChange={(range) => setState({ ...state, ...range })}
        />
        {drill ? (
          <nav aria-label="Drill path">
            <ol className="flex flex-wrap items-center gap-1 text-sm">
              {path.map((step, index) => {
                const last = index === path.length - 1;
                return (
                  <li key={step.level} className="flex items-center gap-1">
                    {last || step.level === "product" ? (
                      <span aria-current="page" className="px-2 py-1 font-semibold">
                        {step.label}
                      </span>
                    ) : (
                      <Button
                        variant="link"
                        size="sm"
                        className="px-2"
                        onClick={() =>
                          step.level === "product"
                            ? undefined
                            : setState(drillUp(state, step.level))
                        }
                      >
                        {step.label}
                      </Button>
                    )}
                    {last ? null : (
                      <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>
        ) : null}
        <Headline state={state} canSeeCost={canSeeCost} />
        <Trend state={state} />
        {showsBills(state) ? (
          <ProductBills state={state} />
        ) : (
          <LevelRows
            state={state}
            canSeeCost={canSeeCost}
            onDrill={drill ? (id) => setState(drillInto(state, id)) : null}
          />
        )}
      </div>
    </>
  );
}

function ChangeNote({ change, days }: { change: number | null; days: number }) {
  const before = `the ${days} ${days === 1 ? "day" : "days"} before`;
  const against = `against ${before}`;
  if (change === null)
    return <span className="text-xs text-muted-foreground">Nothing {against}</span>;
  const percent = `${formatPercentBp(Math.abs(change))}%`;
  if (change === 0)
    return (
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        <Minus className="size-3.5" aria-hidden />
        Same as {before}
      </span>
    );
  const up = change > 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        "flex items-center gap-1 text-xs font-medium",
        up ? "text-success-strong" : "text-destructive-strong",
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {up ? "Up" : "Down"} {percent} {against}
    </span>
  );
}

function Figure({
  label,
  kind,
  value,
  before,
  days,
  extra,
}: {
  label: string;
  kind: ReportColumnKind;
  value: number | null;
  before: number | null;
  days: number;
  extra?: ReactNode;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-1 pt-5">
        <span className="text-sm text-muted-foreground">{label}</span>
        <span className="text-xl font-semibold tabular-nums sm:text-2xl">
          <MeasureValue kind={kind} value={value} />
        </span>
        {extra}
        <ChangeNote change={changeBp(value, before)} days={days} />
      </CardContent>
    </Card>
  );
}

function FigureSkeleton() {
  return (
    <Card>
      <CardContent className="flex flex-col gap-2 pt-5">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-3 w-40" />
      </CardContent>
    </Card>
  );
}

const FIGURE_SLOTS = 4;

function Headline({ state, canSeeCost }: { state: ExecutiveState; canSeeCost: boolean }) {
  const prior = priorPeriod(state.from, state.to);
  const days = businessDaysBetween(state.from, state.to) + 1;
  const now = useAnalyticsQuery(totalsQuery(state, state, canSeeCost), true);
  const before = useAnalyticsQuery(totalsQuery(state, prior, canSeeCost), true);
  const withBaskets = hasBaskets(state);
  const bills = useAnalyticsQuery({ ...basketsQuery(state, state), dimensions: [] }, withBaskets);
  const billsBefore = useAnalyticsQuery(
    { ...basketsQuery(state, prior), dimensions: [] },
    withBaskets,
  );
  if (now.isError) return <ErrorState error={now.error} onRetry={() => void now.refetch()} />;
  if (now.isPending || before.isPending)
    return (
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-busy="true">
        {Array.from({ length: FIGURE_SLOTS }, (_, index) => (
          <FigureSkeleton key={index} />
        ))}
      </div>
    );
  const value = (key: string) => now.data.totals[key] ?? null;
  const was = (key: string) => before.data?.totals[key] ?? null;
  return (
    <section aria-label="Headline figures" className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Figure
          label="Net sales (after returns)"
          kind="money"
          value={value("netOfReturnsPaisa")}
          before={was("netOfReturnsPaisa")}
          days={days}
        />
        {canSeeCost ? (
          <Figure
            label="Gross margin"
            kind="money"
            value={value("marginPaisa")}
            before={was("marginPaisa")}
            days={days}
            extra={
              <span className="text-sm text-muted-foreground">
                <MeasureValue kind="percent_bp" value={value("marginBp")} /> of sales
              </span>
            }
          />
        ) : null}
        <Figure
          label="Quantity sold"
          kind="qty"
          value={value("qtyMilli")}
          before={was("qtyMilli")}
          days={days}
        />
        {withBaskets && bills.data ? (
          <Figure
            label="Bills"
            kind="int"
            value={bills.data.totals.bills ?? null}
            before={billsBefore.data?.totals.bills ?? null}
            days={days}
            extra={
              <span className="text-sm text-muted-foreground">
                Average{" "}
                <MeasureValue kind="money" value={bills.data.totals.avgBasketPaisa ?? null} />
              </span>
            }
          />
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">
        {now.data.refreshedThrough
          ? `Figures up to ${formatDate(now.data.refreshedThrough)}; the store refreshes every night.`
          : "The reporting store has not been filled yet."}
      </p>
    </section>
  );
}

function Trend({ state }: { state: ExecutiveState }) {
  const trend = useAnalyticsQuery(trendQuery(state), true);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Net sales by day</CardTitle>
      </CardHeader>
      <CardContent>
        <TrendBody trend={trend} from={state.from} to={state.to} />
      </CardContent>
    </Card>
  );
}

function TrendBody({
  trend,
  from,
  to,
}: {
  trend: ReturnType<typeof useAnalyticsQuery>;
  from: string;
  to: string;
}) {
  if (trend.isPending) return <Skeleton className="h-40 w-full" />;
  if (trend.isError) return <ErrorState error={trend.error} onRetry={() => void trend.refetch()} />;
  const columns = trendColumns(trend.data, from, to);
  const sold = columns.some((column) => column.value !== 0);
  if (!sold) return <p className="text-sm text-muted-foreground">No sales in these days.</p>;
  return (
    <figure className="flex flex-col gap-2">
      <ol
        className="flex h-40 items-end gap-px border-b border-chart-grid"
        aria-label="Net sales by day"
      >
        {columns.map((column) => (
          <li
            key={column.day}
            className="flex h-full min-w-0 flex-1 items-end"
            title={column.label}
          >
            <span
              className="block w-full rounded-t-sm bg-chart-1"
              // A dynamic chart size: the one place an inline style is allowed (05 §1).
              style={{ height: `${column.percent}%` }}
            />
            <span className="sr-only">
              {formatDate(column.day)}: <MeasureValue kind="money" value={column.value} />
            </span>
          </li>
        ))}
      </ol>
      <figcaption className="flex justify-between text-xs text-muted-foreground">
        <span>{formatDate(from)}</span>
        <span>{formatDate(to)}</span>
      </figcaption>
    </figure>
  );
}

type Row = AnalyticsResultDto["rows"][number];

function RowName({
  row,
  level,
  onDrill,
}: {
  row: Row;
  level: ExecutiveLevel;
  onDrill: ((id: string) => void) | null;
}) {
  const key = row.keys[LEVEL_DIMENSION[level]];
  if (!key) return <>—</>;
  if (key.id === null) return <span className="text-muted-foreground">{key.label}</span>;
  if (!onDrill) return <span className="font-medium">{key.label}</span>;
  const id = key.id;
  const below: Readonly<Record<ExecutiveLevel, string>> = {
    company: "categories",
    branch: "products",
    category: "bills",
  };
  return (
    <Button
      variant="link"
      className="h-auto p-0 text-left font-medium"
      onClick={() => onDrill(id)}
      aria-label={`${key.label}: see its ${below[level]}`}
    >
      {key.label}
    </Button>
  );
}

function ShareBar({ share }: { share: number | null }) {
  if (share === null) return <>—</>;
  const BAR_SCALE = 100;
  return (
    <span className="flex items-center justify-end gap-2">
      <span className="hidden h-2 w-16 rounded-sm bg-chart-grid md:block" aria-hidden>
        <span
          className="block h-full rounded-sm bg-chart-1"
          style={{ width: `${Math.min(BAR_SCALE, Math.round(share / BAR_SCALE))}%` }}
        />
      </span>
      <MeasureValue kind="percent_bp" value={share} />
    </span>
  );
}

function LevelRows({
  state,
  canSeeCost,
  onDrill,
}: {
  state: ExecutiveState;
  canSeeCost: boolean;
  onDrill: ((id: string) => void) | null;
}) {
  const level = executiveLevel(state);
  const rows = useAnalyticsQuery(levelQuery(state, canSeeCost), true);
  const withBills = level === "company";
  const baskets = useAnalyticsQuery(basketsQuery(state, state), withBills);
  const bills = basketsByBranch(baskets.data);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{LEVEL_ROWS[level]}</CardTitle>
      </CardHeader>
      <CardContent>
        <LevelBody
          rows={rows}
          level={level}
          canSeeCost={canSeeCost}
          bills={withBills ? bills : null}
          onDrill={onDrill}
        />
      </CardContent>
    </Card>
  );
}

function LevelBody({
  rows,
  level,
  canSeeCost,
  bills,
  onDrill,
}: {
  rows: ReturnType<typeof useAnalyticsQuery>;
  level: ExecutiveLevel;
  canSeeCost: boolean;
  bills: Map<string, AnalyticsResultDto["totals"]> | null;
  onDrill: ((id: string) => void) | null;
}) {
  if (rows.isPending) return <PageSkeleton rows={6} />;
  if (rows.isError) return <ErrorState error={rows.error} onRetry={() => void rows.refetch()} />;
  const data = rows.data;
  if (data.rows.length === 0)
    return (
      <EmptyState
        icon={SearchX}
        title="No sales in these days"
        description="Choose a longer period, or refresh the reporting store from the workspace."
      />
    );
  const total = data.totals.netOfReturnsPaisa ?? null;
  const dimension = LEVEL_DIMENSION[level];
  const billsOf = (row: Row) => bills?.get(row.keys[dimension]?.id ?? "") ?? null;
  return (
    <>
      <div className="hidden md:block">
        <Table>
          <caption className="sr-only">{LEVEL_ROWS[level]} by net sales</caption>
          <TableHeader>
            <TableRow>
              <TableHead>{data.dimensions[0]?.label}</TableHead>
              <TableHead className="text-right">Net sales</TableHead>
              <TableHead className="text-right">Share</TableHead>
              <TableHead className="text-right">Quantity</TableHead>
              {canSeeCost ? <TableHead className="text-right">Margin</TableHead> : null}
              {canSeeCost ? <TableHead className="text-right">Margin %</TableHead> : null}
              {bills ? <TableHead className="text-right">Bills</TableHead> : null}
              {bills ? <TableHead className="text-right">Average bill</TableHead> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.rows.map((row, index) => (
              <TableRow key={`${index}-${row.keys[dimension]?.id ?? ""}`}>
                <TableCell>
                  <RowName row={row} level={level} onDrill={onDrill} />
                </TableCell>
                <NumberCell kind="money" value={row.values.netOfReturnsPaisa} />
                <TableCell className="text-right tabular-nums">
                  <ShareBar share={shareBp(row.values.netOfReturnsPaisa ?? null, total)} />
                </TableCell>
                <NumberCell kind="qty" value={row.values.qtyMilli} />
                {canSeeCost ? <NumberCell kind="money" value={row.values.marginPaisa} /> : null}
                {canSeeCost ? <NumberCell kind="percent_bp" value={row.values.marginBp} /> : null}
                {bills ? <NumberCell kind="int" value={billsOf(row)?.bills} /> : null}
                {bills ? <NumberCell kind="money" value={billsOf(row)?.avgBasketPaisa} /> : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul className="flex flex-col gap-2 md:hidden" aria-label={LEVEL_ROWS[level]}>
        {data.rows.map((row, index) => (
          <li key={`${index}-${row.keys[dimension]?.id ?? ""}`} className="rounded-md border p-3">
            <div className="mb-2 flex items-start justify-between gap-2">
              <RowName row={row} level={level} onDrill={onDrill} />
              <span className="text-sm">
                <ShareBar share={shareBp(row.values.netOfReturnsPaisa ?? null, total)} />
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
              <dt className="text-muted-foreground">Net sales</dt>
              <dd className="text-right tabular-nums">
                <MeasureValue kind="money" value={row.values.netOfReturnsPaisa ?? null} />
              </dd>
              <dt className="text-muted-foreground">Quantity</dt>
              <dd className="text-right tabular-nums">
                <MeasureValue kind="qty" value={row.values.qtyMilli ?? null} />
              </dd>
              {canSeeCost ? (
                <>
                  <dt className="text-muted-foreground">Margin</dt>
                  <dd className="text-right tabular-nums">
                    <MeasureValue kind="money" value={row.values.marginPaisa ?? null} /> (
                    <MeasureValue kind="percent_bp" value={row.values.marginBp ?? null} />)
                  </dd>
                </>
              ) : null}
              {bills ? (
                <>
                  <dt className="text-muted-foreground">Bills</dt>
                  <dd className="text-right tabular-nums">
                    <MeasureValue kind="int" value={billsOf(row)?.bills ?? null} />
                  </dd>
                </>
              ) : null}
            </dl>
          </li>
        ))}
      </ul>
      {data.truncated ? (
        <p className="mt-3 text-sm text-muted-foreground">
          The {data.rows.length} biggest of {data.totalRows}; open the workspace for the rest.
        </p>
      ) : null}
    </>
  );
}

function NumberCell({ kind, value }: { kind: ReportColumnKind; value: number | null | undefined }) {
  return (
    <TableCell className="text-right tabular-nums">
      <MeasureValue kind={kind} value={value ?? null} />
    </TableCell>
  );
}

// Bills -----------------------------------------------------------------------------------------

const BILLS_PAGE_SIZE = 25;

/** BIZ-08: the bottom of the drill-down — the bills that sold the product in the period. */
function ProductBills({ state }: { state: ExecutiveState }) {
  const [page, setPage] = useState(1);
  const query = billsQuery(state);
  const bills = useQuery({
    queryKey: ["analytics", "executive-bills", state.branchId, query, page],
    queryFn: () =>
      api.list<SaleDto>("/sales", {
        query: { ...query, page, pageSize: BILLS_PAGE_SIZE, sort: "-soldAt" },
        branchId: state.branchId,
      }),
    placeholderData: (previous) => previous,
  });
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle>Bills</CardTitle>
        <Button asChild variant="outline" size="sm">
          <Link href={`/inventory/stock/${state.variantId}`}>Stock card</Link>
        </Button>
      </CardHeader>
      <CardContent>
        <BillsBody bills={bills} page={page} onPage={setPage} />
      </CardContent>
    </Card>
  );
}

function BillsBody({
  bills,
  page,
  onPage,
}: {
  bills: UseQueryResult<ListResult<SaleDto>>;
  page: number;
  onPage: (page: number) => void;
}) {
  if (bills.isPending) return <PageSkeleton rows={6} />;
  if (bills.isError) return <ErrorState error={bills.error} onRetry={() => void bills.refetch()} />;
  const { data, meta } = bills.data;
  if (data.length === 0)
    return (
      <EmptyState
        icon={SearchX}
        title="No bills sold it in these days"
        description="Choose a longer period. Bills come from the live sales, so today counts too."
      />
    );
  const pages = Math.max(1, Math.ceil(meta.total / meta.pageSize));
  return (
    <div className="flex flex-col gap-3">
      <div className="hidden md:block">
        <Table>
          <caption className="sr-only">Bills that sold the product</caption>
          <TableHeader>
            <TableRow>
              <TableHead>Invoice</TableHead>
              <TableHead>Sold</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead className="text-right">Quantity</TableHead>
              <TableHead className="text-right">This product</TableHead>
              <TableHead className="text-right">Bill total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((sale) => (
              <TableRow key={sale.id}>
                <TableCell>
                  <BillLink sale={sale} />
                </TableCell>
                <TableCell>{formatDateTime(sale.soldAt)}</TableCell>
                <TableCell>{sale.customer?.name ?? "Walk-in"}</TableCell>
                <TableCell className="text-right tabular-nums">
                  <MeasureValue kind="qty" value={sale.matched?.qtyMilli ?? null} />
                </TableCell>
                <TableCell className="text-right">
                  <MeasureValue kind="money" value={sale.matched?.netPaisa ?? null} />
                </TableCell>
                <TableCell className="text-right">
                  <Money value={paisa(sale.totals.totalPaisa)} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul className="flex flex-col gap-2 md:hidden" aria-label="Bills">
        {data.map((sale) => (
          <li key={sale.id} className="rounded-md border p-3">
            <div className="mb-1 flex items-start justify-between gap-2">
              <BillLink sale={sale} />
              <MeasureValue kind="money" value={sale.matched?.netPaisa ?? null} />
            </div>
            <p className="text-sm">
              <MeasureValue kind="qty" value={sale.matched?.qtyMilli ?? null} /> ·{" "}
              {sale.customer?.name ?? "Walk-in"}
            </p>
            <p className="text-xs text-muted-foreground">{formatDateTime(sale.soldAt)}</p>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="text-muted-foreground">
          {meta.total.toLocaleString("en-US")} {meta.total === 1 ? "bill" : "bills"}
        </span>
        <span className="flex items-center gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
            Previous
          </Button>
          <span className="tabular-nums">
            {page} / {pages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pages}
            onClick={() => onPage(page + 1)}
          >
            Next
          </Button>
        </span>
      </div>
    </div>
  );
}

function BillLink({ sale }: { sale: SaleDto }) {
  return (
    <Link href={`/sales/${sale.id}`} className="font-mono font-medium text-primary hover:underline">
      {sale.invoiceNo}
    </Link>
  );
}
