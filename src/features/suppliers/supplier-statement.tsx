"use client";

import {
  addBusinessDays,
  businessDateOf,
  paisa,
  type SupplierLedgerEntryDto,
  type SupplierLedgerType,
} from "@supershop/shared";
import { ChevronLeft, ChevronRight, Printer, ReceiptText } from "lucide-react";
import { useState } from "react";
import { Money } from "@/components/money";
import { EmptyState, ErrorState } from "@/components/states";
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
import { PERMISSION_NAMES } from "@/lib/permission-names";
import { formatDate } from "@/lib/format";
import { useSupplierLedger } from "./api";

const PAGE_SIZE = 50;

const TYPE_LABELS: Readonly<Record<SupplierLedgerType, string>> = {
  opening: "Opening balance",
  purchase: "Goods received",
  return: "Purchase return",
  payment: "Payment",
  advance: "Advance",
  adjustment: "Adjustment",
  debit_note: "Debit note",
  consignment: "Consignment sales",
  rent: "Rent",
  advance_tax: "Advance tax collected",
};

/** What a line that lowers what we owe did: "paid", "returned" or "debited". */
export function debitVerb(type: SupplierLedgerType): string {
  if (type === "return") return "returned";
  if (type === "debit_note") return "debited";
  return "paid";
}

function describe(entry: SupplierLedgerEntryDto): string {
  return entry.ref?.number
    ? `${TYPE_LABELS[entry.type]} ${entry.ref.number}`
    : TYPE_LABELS[entry.type];
}

function Amount({ value }: { value: number }) {
  return value === 0 ? (
    <span className="text-muted-foreground">—</span>
  ) : (
    <Money value={paisa(value)} />
  );
}

/** PUR-01: the supplier ledger as a statement — what was bought, returned and paid, by date. */
export function SupplierStatementTab({ supplierId }: { supplierId: string }) {
  const { can } = useSession();
  const allowed = can("supplier_payment.view");
  const today = businessDateOf(new Date());
  const [from, setFrom] = useState(addBusinessDays(today, -89));
  const [to, setTo] = useState(today);
  const [page, setPage] = useState(1);
  const ledger = useSupplierLedger(
    supplierId,
    { from: from || undefined, to: to || undefined, page, pageSize: PAGE_SIZE },
    allowed,
  );

  if (!allowed)
    return (
      <p className="text-sm text-muted-foreground">
        Seeing what is owed to a supplier needs the “{PERMISSION_NAMES["supplier_payment.view"]}”
        permission.
      </p>
    );

  const data = ledger.data?.data;
  const total = ledger.data?.meta?.total ?? data?.entries.length ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const setRange = (nextFrom: string, nextTo: string) => {
    setFrom(nextFrom);
    setTo(nextTo);
    setPage(1);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-2" data-print="hide">
        <div className="flex min-w-0 basis-full items-center gap-2 sm:basis-auto">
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
        </div>
        <Button variant="ghost" onClick={() => setRange("", today)}>
          All time
        </Button>
        <Button variant="outline" className="ml-auto" onClick={() => window.print()}>
          <Printer aria-hidden />
          Print
        </Button>
      </div>

      {ledger.isError ? (
        <div className="rounded-lg border">
          <ErrorState error={ledger.error} onRetry={() => void ledger.refetch()} />
        </div>
      ) : !data ? (
        <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1 rounded-lg border bg-card p-4">
              <dt className="text-sm text-muted-foreground">
                Owed at the start{from ? ` (${formatDate(from)})` : ""}
              </dt>
              <dd className="text-xl font-semibold">
                <Money value={paisa(data.openingBalancePaisa)} />
              </dd>
            </div>
            <div className="flex flex-col gap-1 rounded-lg border bg-card p-4">
              <dt className="text-sm text-muted-foreground">
                Owed at the end{to ? ` (${formatDate(to)})` : ""}
              </dt>
              <dd className="text-xl font-semibold">
                <Money value={paisa(data.closingBalancePaisa)} />
              </dd>
            </div>
          </dl>

          {data.entries.length === 0 ? (
            <div className="rounded-lg border">
              <EmptyState
                icon={ReceiptText}
                title="Nothing in this period"
                description="Goods received, returns and payments appear here as they are posted."
              />
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto rounded-lg border md:block">
                <Table>
                  <caption className="sr-only">Supplier statement</caption>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>Date</TableHead>
                      <TableHead>Entry</TableHead>
                      <TableHead>Branch</TableHead>
                      <TableHead className="text-right">Paid or returned</TableHead>
                      <TableHead className="text-right">Billed</TableHead>
                      <TableHead className="text-right">We owe</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.entries.map((entry) => (
                      <TableRow key={entry.id}>
                        <TableCell className="whitespace-nowrap tabular-nums">
                          {formatDate(entry.businessDate)}
                        </TableCell>
                        <TableCell>
                          <div className="flex min-w-0 flex-col">
                            <span>{describe(entry)}</span>
                            {entry.note && entry.note !== TYPE_LABELS[entry.type] ? (
                              <span className="text-xs text-muted-foreground">{entry.note}</span>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="font-mono">{entry.branch?.code ?? "—"}</TableCell>
                        <TableCell className="text-right">
                          <Amount value={entry.debitPaisa} />
                        </TableCell>
                        <TableCell className="text-right">
                          <Amount value={entry.creditPaisa} />
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          <Money value={paisa(entry.balanceAfterPaisa)} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <ul className="flex flex-col gap-2 md:hidden" aria-label="Supplier statement">
                {data.entries.map((entry) => (
                  <li key={entry.id} className="flex flex-col gap-1 rounded-lg border bg-card p-4">
                    <div className="flex items-start justify-between gap-3">
                      <span className="min-w-0 font-medium">{describe(entry)}</span>
                      {entry.creditPaisa !== 0 ? (
                        <Money value={paisa(entry.creditPaisa)} className="font-medium" />
                      ) : (
                        <span className="whitespace-nowrap font-medium tabular-nums text-success-strong">
                          {debitVerb(entry.type)}{" "}
                          <Money value={paisa(entry.debitPaisa)} className="text-inherit" />
                        </span>
                      )}
                    </div>
                    {entry.note && entry.note !== TYPE_LABELS[entry.type] ? (
                      <span className="text-xs text-muted-foreground">{entry.note}</span>
                    ) : null}
                    <div className="flex items-center justify-between text-sm text-muted-foreground">
                      <span>
                        {formatDate(entry.businessDate)}
                        {entry.branch ? ` · ${entry.branch.code}` : ""}
                      </span>
                      <span>
                        We owe <Money value={paisa(entry.balanceAfterPaisa)} />
                      </span>
                    </div>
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
    </div>
  );
}
