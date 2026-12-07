"use client";

import {
  paisa,
  PAYMENT_INTENT_PROVIDER_LABELS,
  type GatewayReconciliationDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { Scale } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/api";
import { onlinePaymentKeys } from "./api";
import { dhakaToday, monthStart } from "./model";

const ROOT = "/payments/online";

type ProviderRow = GatewayReconciliationDto["providers"][number];

const unsettledHref = (row: ProviderRow) =>
  `${ROOT}?provider=${row.provider}&unsettled=true`;

function Unsettled({ row }: { row: ProviderRow }) {
  if (row.unsettledCount === 0) return <span className="text-muted-foreground">Nothing</span>;
  return (
    <Link href={unsettledHref(row)} className="inline-flex flex-col items-end hover:underline">
      <Money value={paisa(row.unsettledPaisa)} />
      <span className="text-xs text-muted-foreground">{row.unsettledCount} payments</span>
    </Link>
  );
}

function Overdue({ row }: { row: ProviderRow }) {
  if (row.overdueCount === 0) return <Badge tone="success">On time</Badge>;
  return <Badge tone="destructive">{row.overdueCount} overdue</Badge>;
}

/**
 * PAY-07: per gateway, what was taken and refunded in the period, what its settlements paid in,
 * the fees, and what has not been settled yet (overdue past the usual settlement days).
 */
export function GatewayReconciliation() {
  const today = dhakaToday();
  const [range, setRange] = useState({ from: monthStart(today), to: today });
  const query = useQuery({
    queryKey: onlinePaymentKeys.reconciliation(range),
    queryFn: () =>
      api.get<GatewayReconciliationDto>("/online-payments/reconciliation", { query: range }),
    enabled: range.from !== "" && range.to !== "",
  });
  const rows = query.data?.providers ?? [];
  return (
    <>
      <PageHeader
        title="Gateway reconciliation"
        description="What each gateway took for us and what it has paid into the bank. Money not yet settled past the gateway's usual days is overdue: chase the gateway or key its settlement."
      />
      <div className="flex flex-col gap-4">
        <FilterBar
          dateRange={{
            from: range.from,
            to: range.to,
            onChange: ({ from, to }) => setRange({ from, to }),
          }}
          activeCount={0}
          onClear={() => setRange({ from: monthStart(today), to: today })}
        />
        {query.isPending ? <PageSkeleton rows={4} /> : null}
        {query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : null}
        {query.data && rows.length === 0 ? (
          <EmptyState
            icon={Scale}
            title="Nothing taken online in this period"
            description="Choose another period, or turn on a gateway under Settings, Payments."
          />
        ) : null}
        {rows.length > 0 ? (
          <>
            <ul className="flex flex-col gap-2 md:hidden" aria-label="Gateways">
              {rows.map((row) => (
                <li key={row.provider} className="flex flex-col gap-2 rounded-lg border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">
                      {PAYMENT_INTENT_PROVIDER_LABELS[row.provider]}
                    </span>
                    <Overdue row={row} />
                  </div>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                    <dt className="text-muted-foreground">Taken</dt>
                    <dd className="text-right">
                      <Money value={paisa(row.paidPaisa)} />
                    </dd>
                    <dt className="text-muted-foreground">Refunded</dt>
                    <dd className="text-right">
                      <Money value={paisa(row.refundedPaisa)} />
                    </dd>
                    <dt className="text-muted-foreground">Settled</dt>
                    <dd className="text-right">
                      <Money value={paisa(row.settledGrossPaisa)} />
                    </dd>
                    <dt className="text-muted-foreground">Fees</dt>
                    <dd className="text-right">
                      <Money value={paisa(row.feePaisa)} />
                    </dd>
                    <dt className="text-muted-foreground">Not settled</dt>
                    <dd className="text-right">
                      <Unsettled row={row} />
                    </dd>
                  </dl>
                </li>
              ))}
            </ul>
            <div className="hidden rounded-lg border md:block">
              <Table>
                <caption className="sr-only">Gateway reconciliation</caption>
                <TableHeader>
                  <TableRow>
                    <TableHead>Gateway</TableHead>
                    <TableHead className="text-right">Taken</TableHead>
                    <TableHead className="text-right">Refunded</TableHead>
                    <TableHead className="text-right">Settled</TableHead>
                    <TableHead className="text-right">Fees</TableHead>
                    <TableHead className="text-right">Not settled</TableHead>
                    <TableHead>Settling</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={row.provider}>
                      <TableCell className="font-medium">
                        {PAYMENT_INTENT_PROVIDER_LABELS[row.provider]}
                      </TableCell>
                      <TableCell className="text-right">
                        <Money value={paisa(row.paidPaisa)} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Money value={paisa(row.refundedPaisa)} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Money value={paisa(row.settledGrossPaisa)} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Money value={paisa(row.feePaisa)} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Unsettled row={row} />
                      </TableCell>
                      <TableCell>
                        <Overdue row={row} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        ) : null}
      </div>
    </>
  );
}
