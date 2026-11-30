"use client";

import {
  businessDateOf,
  formatPercentBp,
  formatQty,
  milliQty,
  paisa,
  type DashboardDayDto,
  type DashboardDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownRight, ArrowRight, ArrowUpRight, Minus } from "lucide-react";
import Link from "next/link";
import { parseAsString, useQueryStates } from "nuqs";
import type { ReactNode } from "react";
import { Money } from "@/components/money";
import { ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate, formatDateTime } from "@/lib/format";
import { HourlyChart, hourLabel } from "./hourly-chart";

/** Change from `previous` to `current` in basis points (+1250 = 12.5% up); null when there is no base. */
export function changeBp(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) * 10_000) / Math.abs(previous));
}

/** "12.5% up on yesterday", "3% down on last Monday", "same as …", "nothing yesterday". */
export function changeText(current: number, previous: number, against: string): string {
  const change = changeBp(current, previous);
  if (change === null) return current === 0 ? `nothing ${against} either` : `nothing ${against}`;
  if (change === 0) return `same as ${against}`;
  return `${formatPercentBp(Math.abs(change))}% ${change > 0 ? "up" : "down"} on ${against}`;
}

/** "+12.5%", "−3%", "0%", or "—" when there is no base: for tight table cells. */
export function shortChange(current: number, previous: number): string {
  const change = changeBp(current, previous);
  if (change === null) return "—";
  if (change === 0) return "0%";
  return `${change > 0 ? "+" : "−"}${formatPercentBp(Math.abs(change))}%`;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "last Monday": the same weekday a week before `date`. */
export function lastWeekLabel(date: string): string {
  return `last ${WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()] ?? "week"}`;
}

function Trend({ current, previous }: { current: number; previous: number }) {
  const change = changeBp(current, previous);
  const Icon = change === null || change === 0 ? Minus : change > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <Icon
      className={cn(
        "size-4 shrink-0",
        change !== null && change > 0 && "text-success-strong",
        change !== null && change < 0 && "text-destructive-strong",
        (change === null || change === 0) && "text-muted-foreground",
      )}
      aria-hidden
    />
  );
}

function Tile({
  label,
  value,
  href,
  children,
}: {
  label: string;
  value: ReactNode;
  href: string;
  children?: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="group flex flex-col gap-1 rounded-lg border bg-card p-4 transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
    >
      <span className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
        {label}
        <ArrowRight
          className="size-3.5 opacity-0 transition-opacity group-hover:opacity-100"
          aria-hidden
        />
      </span>
      <span className="text-xl font-semibold tabular-nums sm:text-2xl">{value}</span>
      {children ? (
        <span className="flex flex-col gap-0.5 text-xs text-muted-foreground">{children}</span>
      ) : null}
    </Link>
  );
}

function Compare({
  pick,
  data,
  week,
}: {
  pick: (day: DashboardDayDto) => number;
  data: Pick<DashboardDto, "today" | "yesterday" | "lastWeek">;
  week: string;
}) {
  return (
    <>
      <span className="flex items-center gap-1">
        <Trend current={pick(data.today)} previous={pick(data.yesterday)} />
        {changeText(pick(data.today), pick(data.yesterday), "the day before")}
      </span>
      <span className="flex items-center gap-1">
        <Trend current={pick(data.today)} previous={pick(data.lastWeek)} />
        {changeText(pick(data.today), pick(data.lastWeek), week)}
      </span>
    </>
  );
}

/** RPT-01: the day at a glance — selling, money position, hours, best sellers and branches. */
export function SalesDashboard() {
  const { me, can } = useSession();
  const today = businessDateOf(new Date());
  const [filters, setFilters] = useQueryStates(
    { date: parseAsString.withDefault(today), branch: parseAsString.withDefault("") },
    { history: "replace" },
  );
  const dashboard = useQuery({
    queryKey: ["dashboard", filters.date, filters.branch],
    queryFn: () =>
      api.get<DashboardDto>("/dashboard", {
        query: { date: filters.date, ...(filters.branch ? { branchId: filters.branch } : {}) },
      }),
    refetchInterval: filters.date === today ? 60_000 : false,
  });
  const data = dashboard.data;
  const isToday = filters.date === today;
  const dayWord = isToday ? "Today" : formatDate(filters.date);
  const week = lastWeekLabel(filters.date);
  const day = `from=${filters.date}&to=${filters.date}${filters.branch ? `&branch=${filters.branch}` : ""}`;

  return (
    <section aria-labelledby="dashboard-day" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 id="dashboard-day" className="text-lg font-semibold">
            {isToday ? "Today" : formatDate(filters.date)}
          </h2>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {data
              ? `Updated ${formatDateTime(data.generatedAt)}${isToday ? " · refreshes every minute" : ""}`
              : "Loading the day's figures…"}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="dashboard-date">Day</Label>
            <Input
              id="dashboard-date"
              type="date"
              value={filters.date}
              max={today}
              onChange={(event) => void setFilters({ date: event.target.value || today })}
              className="w-44"
            />
          </div>
          {me.branches.length > 1 ? (
            <div className="flex w-full flex-col gap-1.5 sm:w-60">
              <Label htmlFor="dashboard-branch">Branch</Label>
              <SelectControl
                id="dashboard-branch"
                value={filters.branch}
                onChange={(value) => void setFilters({ branch: value })}
                placeholder="Every branch"
                noneLabel="Every branch"
                options={me.branches.map((branch) => ({
                  value: branch.id,
                  label: `${branch.code} · ${branch.name}`,
                }))}
              />
            </div>
          ) : null}
        </div>
      </div>

      {dashboard.isError ? (
        <ErrorState error={dashboard.error} onRetry={() => void dashboard.refetch()} />
      ) : !data ? (
        <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading the dashboard">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((key) => (
              <Skeleton key={key} className="h-28" />
            ))}
          </div>
          <Skeleton className="h-72" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4">
            <Tile
              label={`${dayWord}'s sales`}
              value={<Money value={paisa(data.today.salesPaisa)} />}
              href={`/reports/sales_summary?groupBy=hour&${day}`}
            >
              <Compare pick={(entry) => entry.salesPaisa} data={data} week={week} />
            </Tile>
            <Tile
              label="Bills"
              value={data.today.bills.toLocaleString("en-US")}
              href={`/reports/sales_summary?groupBy=cashier&${day}`}
            >
              <span>
                Average basket <Money value={paisa(data.today.averageBasketPaisa)} />
              </span>
              <span className="flex items-center gap-1">
                <Trend current={data.today.bills} previous={data.lastWeek.bills} />
                {changeText(data.today.bills, data.lastWeek.bills, week)}
              </span>
            </Tile>
            {data.today.grossProfitPaisa !== null ? (
              <Tile
                label="Gross profit"
                value={<Money value={paisa(data.today.grossProfitPaisa)} />}
                href={`/reports/gross_margin?groupBy=product&${day}`}
              >
                <Compare pick={(entry) => entry.grossProfitPaisa ?? 0} data={data} week={week} />
              </Tile>
            ) : null}
            <Tile
              label="Returns"
              value={<Money value={paisa(data.today.returnsPaisa)} />}
              href={`/reports/sale_returns?${day}`}
            >
              <span>
                The day before <Money value={paisa(data.yesterday.returnsPaisa)} />
              </span>
            </Tile>
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-3 min-[420px]:grid-cols-2 lg:grid-cols-5">
            <Tile
              label="Cash in hand"
              value={<Money value={paisa(data.cashInHandPaisa)} />}
              href={`/reports/cash_book?${day}`}
            >
              <span>Tills and safes at the end of the day</span>
            </Tile>
            <Tile
              label="Customers owe"
              value={<Money value={paisa(data.receivablePaisa)} />}
              href={`/credit/ageing${filters.branch ? `?branch=${filters.branch}` : ""}`}
            >
              <span>Unpaid credit bills now</span>
            </Tile>
            <Tile
              label="Owed to suppliers"
              value={<Money value={paisa(data.payablePaisa)} />}
              href="/purchasing/payables"
            >
              <span>
                Advances paid <Money value={paisa(data.supplierAdvancesPaisa)} />
              </span>
            </Tile>
            <Tile
              label="Wallet takings to verify"
              value={<Money value={paisa(data.unverifiedMfs.amountPaisa)} />}
              href="/cash/wallet"
            >
              <span>
                {data.unverifiedMfs.count} payment{data.unverifiedMfs.count === 1 ? "" : "s"} not
                matched to a statement
              </span>
            </Tile>
            <Tile
              label="Open shifts"
              value={data.openShifts.toLocaleString("en-US")}
              href="/shifts"
            >
              <span>Counters selling now</span>
            </Tile>
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardHeader className="flex-row items-start justify-between gap-2">
                <div className="flex flex-col gap-1">
                  <CardTitle>Sales by hour</CardTitle>
                  <CardDescription>Net sales in each hour, against the day before</CardDescription>
                </div>
                <Button variant="ghost" size="sm" asChild>
                  <Link href={`/reports/sales_summary?groupBy=hour&${day}`}>Report</Link>
                </Button>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <HourlyChart
                  points={data.hourly}
                  todayLabel={dayWord}
                  compareLabel="The day before"
                />
                <details className="text-sm">
                  <summary className="cursor-pointer text-muted-foreground">
                    Show as a table
                  </summary>
                  <div className="mt-2 max-h-64 overflow-auto rounded-md border">
                    <Table>
                      <caption className="sr-only">Net sales by hour</caption>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead>Hour</TableHead>
                          <TableHead className="text-right">{dayWord}</TableHead>
                          <TableHead className="text-right">The day before</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data.hourly
                          .filter((point) => point.todayPaisa !== 0 || point.yesterdayPaisa !== 0)
                          .map((point) => (
                            <TableRow key={point.hour}>
                              <TableCell>{hourLabel(point.hour)}</TableCell>
                              <TableCell className="text-right">
                                <Money value={paisa(point.todayPaisa)} />
                              </TableCell>
                              <TableCell className="text-right">
                                <Money value={paisa(point.yesterdayPaisa)} />
                              </TableCell>
                            </TableRow>
                          ))}
                      </TableBody>
                    </Table>
                  </div>
                </details>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex-row items-start justify-between gap-2">
                <div className="flex flex-col gap-1">
                  <CardTitle>Best sellers</CardTitle>
                  <CardDescription>{dayWord}&apos;s top ten by value</CardDescription>
                </div>
                <Button variant="ghost" size="sm" asChild>
                  <Link href={`/reports/sales_by_item?groupBy=product&${day}`}>Report</Link>
                </Button>
              </CardHeader>
              <CardContent>
                {data.topProducts.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">Nothing sold yet</p>
                ) : (
                  <ol className="flex flex-col divide-y">
                    {data.topProducts.map((product, index) => (
                      <li key={product.variantId}>
                        <Link
                          href={`/inventory/stock/${product.variantId}`}
                          className="flex items-center gap-3 py-2 hover:bg-muted/50 sm:px-1"
                        >
                          <span className="w-5 text-right text-sm text-muted-foreground tabular-nums">
                            {index + 1}
                          </span>
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate text-sm font-medium">{product.name}</span>
                            <span className="text-xs text-muted-foreground">
                              {formatQty(milliQty(product.qtyMilli))} sold
                            </span>
                          </span>
                          <Money value={paisa(product.salesPaisa)} className="text-sm" />
                        </Link>
                      </li>
                    ))}
                  </ol>
                )}
              </CardContent>
            </Card>
          </div>

          {data.byBranch.length > 1 ? (
            <Card>
              <CardHeader className="flex-row items-start justify-between gap-2">
                <div className="flex flex-col gap-1">
                  <CardTitle>Branches</CardTitle>
                  <CardDescription>
                    Each branch&apos;s day against the day before and {week}
                  </CardDescription>
                </div>
                <Button variant="ghost" size="sm" asChild>
                  <Link href={`/reports/sales_summary?groupBy=branch&${day}`}>Report</Link>
                </Button>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <caption className="sr-only">Branches</caption>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>Branch</TableHead>
                        <TableHead className="text-right">Sales</TableHead>
                        <TableHead className="text-right">Bills</TableHead>
                        <TableHead>Against the day before</TableHead>
                        <TableHead>Against {week}</TableHead>
                        <TableHead className="text-right">Cash in hand</TableHead>
                        <TableHead className="text-right">Open shifts</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.byBranch.map((row) => (
                        <TableRow key={row.branch.id}>
                          <TableCell>
                            <button
                              type="button"
                              className="text-left font-medium hover:underline"
                              onClick={() => void setFilters({ branch: row.branch.id })}
                            >
                              {row.branch.code} · {row.branch.name}
                            </button>
                          </TableCell>
                          <TableCell className="text-right">
                            <Money value={paisa(row.today.salesPaisa)} />
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {row.today.bills}
                          </TableCell>
                          <TableCell>
                            <span className="flex items-center gap-1 text-sm whitespace-nowrap">
                              <Trend
                                current={row.today.salesPaisa}
                                previous={row.yesterday.salesPaisa}
                              />
                              {shortChange(row.today.salesPaisa, row.yesterday.salesPaisa)}
                            </span>
                          </TableCell>
                          <TableCell>
                            <span className="flex items-center gap-1 text-sm whitespace-nowrap">
                              <Trend
                                current={row.today.salesPaisa}
                                previous={row.lastWeek.salesPaisa}
                              />
                              {shortChange(row.today.salesPaisa, row.lastWeek.salesPaisa)}
                            </span>
                          </TableCell>
                          <TableCell className="text-right">
                            <Money value={paisa(row.cashInHandPaisa)} />
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {row.openShifts}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          ) : null}
          {can("report.sales") ? null : (
            <p className="text-xs text-muted-foreground">
              The reports behind these figures need the sales report permission.
            </p>
          )}
        </>
      )}
    </section>
  );
}
