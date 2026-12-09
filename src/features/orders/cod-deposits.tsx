"use client";

import { businessDateOf, paisa, type CodDepositReportDto } from "@supershop/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Wallet } from "lucide-react";
import { useState } from "react";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSession } from "@/features/auth/session";
import { lastDays } from "@/features/supplier-portal/api";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { orderKeys } from "./api";
import { varianceText } from "./cod-hand-in";

const PAGE_SIZE = 50;

/** A variance as a badge: short is a loss, over is a question; exact needs nothing. */
function VarianceBadge({ variancePaisa }: { variancePaisa: number }) {
  if (variancePaisa === 0) return <Badge tone="success">Exact</Badge>;
  return (
    <Badge tone={variancePaisa < 0 ? "destructive" : "warning"}>
      {varianceText(variancePaisa)}
    </Badge>
  );
}

/** ONL-32: riders' cash hand-ins, what the orders took against what was counted, by rider. */
export function CodDeposits() {
  const { activeBranch } = useSession();
  const [range, setRange] = useState(() => lastDays(30, businessDateOf(new Date())));
  const [onlyDifferences, setOnlyDifferences] = useState(false);
  const [riderId, setRiderId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const valid = Boolean(range.from && range.to && range.from <= range.to);
  const query = {
    branchId: activeBranch?.id,
    from: range.from,
    to: range.to,
    ...(onlyDifferences ? { withVariance: "true" } : {}),
    ...(riderId ? { riderId } : {}),
    page,
    pageSize: PAGE_SIZE,
  };
  const report = useQuery({
    queryKey: [...orderKeys.all, "cod-deposits", query],
    queryFn: () => api.getPage<CodDepositReportDto>("/orders/cod-deposits", { query }),
    enabled: valid,
    placeholderData: keepPreviousData,
  });
  const pages = Math.max(1, Math.ceil((report.data?.meta?.total ?? 0) / PAGE_SIZE));
  const data = report.data?.data;
  return (
    <>
      <PageHeader
        title="Hand-ins and differences"
        breadcrumbs={[
          { label: "Online orders", href: "/online-orders" },
          { label: "Cash from riders", href: "/online-orders/cod" },
          { label: "Hand-ins" },
        ]}
        description="Each rider's cash put in a drawer: what the orders took, what was counted and the difference."
      />
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="deposits-from">From</Label>
          <Input
            id="deposits-from"
            type="date"
            className="w-40"
            value={range.from}
            max={range.to || undefined}
            onChange={(event) => {
              setRange({ ...range, from: event.target.value });
              setPage(1);
            }}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="deposits-to">To</Label>
          <Input
            id="deposits-to"
            type="date"
            className="w-40"
            value={range.to}
            min={range.from || undefined}
            onChange={(event) => {
              setRange({ ...range, to: event.target.value });
              setPage(1);
            }}
          />
        </div>
        <label className="flex h-9 items-center gap-2 text-sm">
          <Checkbox
            checked={onlyDifferences}
            onCheckedChange={(value) => {
              setOnlyDifferences(value === true);
              setPage(1);
            }}
          />
          Only with a difference
        </label>
        {riderId ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setRiderId(null);
              setPage(1);
            }}
          >
            Every rider
          </Button>
        ) : null}
      </div>
      {!valid ? (
        <p className="text-sm text-muted-foreground">Choose a start and end date.</p>
      ) : report.isPending ? (
        <PageSkeleton rows={5} />
      ) : report.isError ? (
        <ErrorState error={report.error} onRetry={() => void report.refetch()} />
      ) : !data || data.deposits.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title="No hand-ins"
          description={
            onlyDifferences
              ? "No hand-in in these dates was short or over."
              : "Riders' cash appears here once it is put in a drawer."
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_20rem] lg:items-start">
          <Card>
            <CardContent className="p-0">
              <ul className="divide-y" aria-label="Hand-ins">
                {data.deposits.map((deposit) => (
                  <li
                    key={deposit.id}
                    className="flex flex-col gap-2 px-4 py-3 text-sm sm:flex-row sm:items-center sm:gap-4 sm:px-6"
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-medium">{deposit.rider?.name ?? "No rider"}</span>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(deposit.createdAt)} · {deposit.orderCount} order
                        {deposit.orderCount === 1 ? "" : "s"} · to {deposit.cashier.name}
                      </span>
                    </span>
                    <dl className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
                      <div className="flex gap-1">
                        <dt className="text-muted-foreground">Took</dt>
                        <dd>
                          <Money value={paisa(deposit.expectedPaisa)} />
                        </dd>
                      </div>
                      <div className="flex gap-1">
                        <dt className="text-muted-foreground">Counted</dt>
                        <dd>
                          <Money value={paisa(deposit.countedPaisa)} />
                        </dd>
                      </div>
                      <div>
                        <dt className="sr-only">Difference</dt>
                        <dd>
                          <VarianceBadge variancePaisa={deposit.variancePaisa} />
                        </dd>
                      </div>
                    </dl>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">By rider</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <p className="text-xs text-muted-foreground">
                {formatDate(range.from)} – {formatDate(range.to)}
              </p>
              <ul className="flex flex-col gap-2">
                {data.riders.map((entry) => (
                  <li key={entry.rider?.id ?? "none"}>
                    <button
                      type="button"
                      disabled={!entry.rider}
                      aria-pressed={entry.rider?.id === riderId}
                      onClick={() => {
                        setRiderId(entry.rider?.id ?? null);
                        setPage(1);
                      }}
                      className="flex w-full flex-col gap-1 rounded-md border p-3 text-left text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring aria-pressed:border-primary disabled:cursor-default disabled:hover:bg-transparent"
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-medium">{entry.rider?.name ?? "No rider"}</span>
                        <VarianceBadge variancePaisa={entry.variancePaisa} />
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {entry.deposits} hand-in{entry.deposits === 1 ? "" : "s"} · took{" "}
                        <Money value={paisa(entry.expectedPaisa)} />, counted{" "}
                        <Money value={paisa(entry.countedPaisa)} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      )}
      {pages > 1 ? (
        <nav aria-label="Pages" className="flex items-center justify-center gap-3">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft aria-hidden />
            Previous
          </Button>
          <span className="text-sm text-muted-foreground">
            Page {page} of {pages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
          >
            Next
            <ChevronRight aria-hidden />
          </Button>
        </nav>
      ) : null}
    </>
  );
}
