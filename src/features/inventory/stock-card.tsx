"use client";

import {
  addBusinessDays,
  businessDateOf,
  milliQty,
  paisa,
  STOCK_MOVEMENT_TYPE_LABELS,
  type StockMovementDto,
} from "@supershop/shared";
import { AlertTriangle, ChevronLeft, ChevronRight, History, Printer } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Money, Qty } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { PlacementsCard } from "@/features/shelf/placements";
import { formatDate, formatDateTime } from "@/lib/format";
import { useStockCard, useVariantStock } from "./api";
import { itemName } from "./stock-list";

const PAGE_SIZE = 50;
const crumbs = [{ label: "Stock", href: "/inventory" }];

/** Documents that have their own page, by the movement's reference type. */
const REF_LINKS: Readonly<Record<string, string>> = {
  transfer: "/inventory/transfers",
  adjustment: "/inventory/adjustments",
  stock_count: "/inventory/counts",
  repack: "/inventory/repacks",
};

function Reference({ movement }: { movement: StockMovementDto }) {
  const label = movement.ref.number ?? STOCK_MOVEMENT_TYPE_LABELS[movement.type];
  const base = REF_LINKS[movement.ref.type];
  return base ? (
    <Link
      href={`${base}/${movement.ref.id}`}
      className="font-medium text-primary underline-offset-4 hover:underline"
    >
      {label}
    </Link>
  ) : (
    <span>{label}</span>
  );
}

/** INV-01, INV-03: one SKU's stock — by location and batch — and every movement behind it. */
export function StockCard({ variantId }: { variantId: string }) {
  const { activeBranch, can } = useSession();
  const branchId = activeBranch?.id ?? null;
  const stock = useVariantStock(variantId, branchId);
  const today = businessDateOf(new Date());
  const [from, setFrom] = useState(addBusinessDays(today, -29));
  const [to, setTo] = useState(today);
  const [page, setPage] = useState(1);
  const card = useStockCard(variantId, {
    from: from || undefined,
    to: to || undefined,
    page,
    pageSize: PAGE_SIZE,
    ...(branchId ? { branchId } : {}),
  });
  const showCost = can("cost.view");

  if (stock.isPending || stock.isError) {
    return (
      <>
        <PageHeader title="Stock card" breadcrumbs={crumbs} />
        {stock.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={stock.error} onRetry={() => void stock.refetch()} />
        )}
      </>
    );
  }
  const data = stock.data;
  const unit = data.variant.unitCode;
  const movements = card.data?.data.movements ?? [];
  const total = card.data?.meta?.total ?? movements.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const setRange = (nextFrom: string, nextTo: string) => {
    setFrom(nextFrom);
    setTo(nextTo);
    setPage(1);
  };

  return (
    <>
      <PageHeader
        title={itemName(data.variant)}
        description={
          <>
            <span className="font-mono">{data.variant.sku}</span> · {data.branch.code} ·{" "}
            {data.branch.name}
          </>
        }
        breadcrumbs={[...crumbs, { label: data.variant.sku }]}
        primaryAction={
          <Button variant="outline" onClick={() => window.print()}>
            <Printer aria-hidden />
            Print
          </Button>
        }
      />
      <div className="flex flex-col gap-6">
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="flex flex-col gap-1 rounded-lg border bg-card p-4">
            <dt className="text-sm text-muted-foreground">On hand</dt>
            <dd className="text-2xl font-semibold">
              <Qty value={milliQty(data.onHandMilli)} unit={unit} />
            </dd>
          </div>
          {data.locations.map((entry) => (
            <div
              key={entry.location.id}
              className="flex flex-col gap-1 rounded-lg border bg-card p-4"
            >
              <dt className="text-sm text-muted-foreground">
                {entry.location.code} · {entry.location.name}
              </dt>
              <dd className="text-xl font-semibold">
                <Qty value={milliQty(entry.qtyMilli)} unit={unit} />
              </dd>
            </div>
          ))}
          {showCost && data.avgCostPaisa !== undefined ? (
            <div className="flex flex-col gap-1 rounded-lg border bg-card p-4">
              <dt className="text-sm text-muted-foreground">Average cost</dt>
              <dd className="text-xl font-semibold">
                <Money value={paisa(data.avgCostPaisa)} />
              </dd>
              {data.valuePaisa !== undefined ? (
                <dd className="text-xs text-muted-foreground">
                  Value <Money value={paisa(data.valuePaisa)} />
                </dd>
              ) : null}
            </div>
          ) : null}
        </dl>
        <PlacementsCard variantId={variantId} branchId={branchId} unitCode={unit} />

        {data.batches.length > 0 ? (
          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold">Batches</h2>
            <p className="text-sm text-muted-foreground">
              Sold first-expiry-first-out. Expired batches cannot be sold.
            </p>
            <ul
              className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3"
              aria-label="Batches"
            >
              {data.batches.map((batch) => (
                <li key={batch.id} className="flex flex-col gap-1 rounded-lg border bg-card p-4">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-sm">{batch.batchNo ?? "No batch number"}</span>
                    <Qty value={milliQty(batch.onHandMilli)} unit={unit} className="font-medium" />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    {batch.expiryDate ? (
                      <span>Expires {formatDate(batch.expiryDate)}</span>
                    ) : (
                      <span>No expiry date</span>
                    )}
                    {batch.expired ? (
                      <Badge tone="destructive">
                        <AlertTriangle aria-hidden />
                        Expired
                      </Badge>
                    ) : null}
                    {batch.mrpPaisa !== null ? (
                      <span>
                        · MRP <Money value={paisa(batch.mrpPaisa)} />
                      </span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 className="text-base font-semibold">Movements</h2>
            <div className="flex min-w-0 flex-wrap items-center gap-2" data-print="hide">
              <Input
                type="date"
                aria-label="From date"
                value={from}
                max={to || today}
                onChange={(event) => setRange(event.target.value, to)}
                className="min-w-0 sm:w-40"
              />
              <span className="text-muted-foreground" aria-hidden>
                –
              </span>
              <Input
                type="date"
                aria-label="To date"
                value={to}
                min={from || undefined}
                max={today}
                onChange={(event) => setRange(from, event.target.value)}
                className="min-w-0 sm:w-40"
              />
              <Button variant="ghost" onClick={() => setRange("", today)}>
                All time
              </Button>
            </div>
          </div>

          {card.isError ? (
            <div className="rounded-lg border">
              <ErrorState error={card.error} onRetry={() => void card.refetch()} />
            </div>
          ) : !card.data ? (
            <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                Opening{" "}
                <Qty
                  value={milliQty(card.data.data.openingMilli)}
                  unit={unit}
                  className="text-foreground"
                />{" "}
                · closing{" "}
                <Qty
                  value={milliQty(card.data.data.closingMilli)}
                  unit={unit}
                  className="text-foreground"
                />
              </p>
              {movements.length === 0 ? (
                <div className="rounded-lg border">
                  <EmptyState
                    icon={History}
                    title="No movements in this period"
                    description="Receipts, sales, transfers, adjustments and counts appear here."
                  />
                </div>
              ) : (
                <>
                  <div className="hidden overflow-x-auto rounded-lg border md:block">
                    <Table>
                      <caption className="sr-only">Stock movements</caption>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead>When</TableHead>
                          <TableHead>What</TableHead>
                          <TableHead>Document</TableHead>
                          <TableHead>Location</TableHead>
                          <TableHead className="text-right">In / out</TableHead>
                          <TableHead className="text-right">Balance</TableHead>
                          {showCost ? (
                            <TableHead className="text-right">Unit cost</TableHead>
                          ) : null}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {movements.map((movement) => (
                          <TableRow key={movement.id}>
                            <TableCell className="whitespace-nowrap tabular-nums">
                              <time
                                dateTime={movement.createdAt}
                                title={formatDateTime(movement.createdAt)}
                              >
                                {formatDate(movement.businessDate)}
                              </time>
                            </TableCell>
                            <TableCell>
                              <div className="flex flex-col">
                                <span className="flex flex-wrap items-center gap-2">
                                  {STOCK_MOVEMENT_TYPE_LABELS[movement.type]}
                                  {movement.wentNegative ? (
                                    <Badge tone="destructive">
                                      <AlertTriangle aria-hidden />
                                      Went negative
                                    </Badge>
                                  ) : null}
                                </span>
                                <span className="text-xs text-muted-foreground">
                                  {[
                                    movement.createdBy?.name,
                                    movement.note,
                                    movement.batch?.batchNo
                                      ? `batch ${movement.batch.batchNo}`
                                      : null,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </span>
                              </div>
                            </TableCell>
                            <TableCell>
                              <Reference movement={movement} />
                            </TableCell>
                            <TableCell className="font-mono">{movement.location.code}</TableCell>
                            <TableCell className="text-right font-medium">
                              <Qty
                                value={milliQty(movement.qtyMilli)}
                                className={
                                  movement.qtyMilli > 0 ? "text-success-strong" : undefined
                                }
                              />
                            </TableCell>
                            <TableCell className="text-right">
                              <Qty value={milliQty(movement.balanceMilli)} />
                            </TableCell>
                            {showCost ? (
                              <TableCell className="text-right">
                                {movement.unitCostPaisa === undefined ? (
                                  "—"
                                ) : (
                                  <Money value={paisa(movement.unitCostPaisa)} />
                                )}
                              </TableCell>
                            ) : null}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  <ul className="flex flex-col gap-2 md:hidden" aria-label="Stock movements">
                    {movements.map((movement) => (
                      <li
                        key={movement.id}
                        className="flex flex-col gap-1 rounded-lg border bg-card p-4"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-medium">
                            {STOCK_MOVEMENT_TYPE_LABELS[movement.type]}
                          </span>
                          <Qty
                            value={milliQty(movement.qtyMilli)}
                            unit={unit}
                            className={
                              movement.qtyMilli > 0
                                ? "font-medium text-success-strong"
                                : "font-medium"
                            }
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
                          <span>
                            {formatDate(movement.businessDate)} · {movement.location.code} ·{" "}
                            <Reference movement={movement} />
                          </span>
                          <span>
                            Balance <Qty value={milliQty(movement.balanceMilli)} />
                          </span>
                        </div>
                        {movement.wentNegative ? (
                          <Badge tone="destructive" className="self-start">
                            <AlertTriangle aria-hidden />
                            Went negative
                          </Badge>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {total > PAGE_SIZE ? (
                <div
                  className="flex items-center justify-between gap-2 text-sm text-muted-foreground"
                  data-print="hide"
                >
                  <span className="tabular-nums" aria-live="polite">
                    {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() => setPage(page - 1)}
                      disabled={page <= 1}
                      aria-label="Previous page"
                    >
                      <ChevronLeft aria-hidden />
                    </Button>
                    <span className="min-w-16 text-center tabular-nums">
                      {page} / {pages}
                    </span>
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() => setPage(page + 1)}
                      disabled={page >= pages}
                      aria-label="Next page"
                    >
                      <ChevronRight aria-hidden />
                    </Button>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </section>
      </div>
    </>
  );
}
