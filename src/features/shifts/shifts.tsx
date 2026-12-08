"use client";

import {
  CASH_MOVEMENT_TYPE_LABELS,
  formatBDT,
  PAYMENT_METHOD_LABELS,
  paisa,
  type CashMovementDto,
  type CashMovementType,
  type ShiftDto,
  type ShiftReportDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Coins, Lock, Printer, ShieldAlert, Timer, Wallet } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DenominationCount, countsTotal, type Counts } from "@/components/denomination-count";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate, formatDateTime } from "@/lib/format";

const shiftKeys = {
  all: ["shifts"] as const,
  list: (query: object) => ["shifts", "list", query] as const,
  detail: (id: string) => ["shifts", "detail", id] as const,
  movements: (id: string) => ["shifts", "movements", id] as const,
  report: (id: string, kind: string) => ["shifts", "report", id, kind] as const,
};

function ShiftStatusBadge({ shift }: { shift: ShiftDto }) {
  return shift.status === "open" ? (
    <StatusBadge status="pending" label="Open" />
  ) : (
    <StatusBadge status="completed" label="Closed" />
  );
}

/** Over (+) is shown as a warning, short (−) as destructive; zero is fine. */
function Variance({ value, className }: { value: number | null; className?: string }) {
  if (value === null) return <span className={className}>—</span>;
  return (
    <span
      className={cn(
        "whitespace-nowrap tabular-nums font-medium",
        value < 0
          ? "text-destructive-strong"
          : value > 0
            ? "text-warning-strong"
            : "text-success-strong",
        className,
      )}
    >
      {value > 0 ? "+" : ""}
      <Money value={paisa(value)} className="text-inherit" />
    </span>
  );
}

const columns: ColumnDef<ShiftDto>[] = [
  {
    id: "number",
    header: "Shift",
    cell: ({ row }) => (
      <Link href={`/shifts/${row.original.id}`} className="font-mono font-medium hover:underline">
        {row.original.number}
      </Link>
    ),
    meta: { label: "Shift", csv: (shift) => shift.number },
  },
  {
    id: "terminal",
    header: "Counter",
    cell: ({ row }) => `${row.original.terminal.code} · ${row.original.cashier.name}`,
    meta: { label: "Counter", csv: (shift) => `${shift.terminal.code} ${shift.cashier.name}` },
  },
  {
    id: "openedAt",
    header: "Opened",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">{formatDateTime(row.original.openedAt)}</span>
    ),
    meta: { label: "Opened", sortField: "openedAt", csv: (shift) => shift.openedAt },
  },
  {
    id: "closedAt",
    header: "Closed",
    cell: ({ row }) =>
      row.original.closedAt ? (
        <span className="whitespace-nowrap">{formatDateTime(row.original.closedAt)}</span>
      ) : (
        "—"
      ),
    meta: {
      label: "Closed",
      sortField: "closedAt",
      lowPriority: true,
      csv: (shift) => shift.closedAt ?? "",
    },
  },
  {
    id: "expected",
    header: "Expected",
    cell: ({ row }) =>
      row.original.expectedCashPaisa === null ? (
        "—"
      ) : (
        <Money value={paisa(row.original.expectedCashPaisa)} />
      ),
    meta: {
      label: "Expected",
      align: "right",
      lowPriority: true,
      csv: (shift) => shift.expectedCashPaisa ?? "",
    },
  },
  {
    id: "variance",
    header: "Over / short",
    cell: ({ row }) => <Variance value={row.original.variancePaisa} />,
    meta: { label: "Over / short", align: "right", csv: (shift) => shift.variancePaisa ?? "" },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <ShiftStatusBadge shift={row.original} />,
    meta: { label: "Status", csv: (shift) => shift.status },
  },
];

/** POS-11, POS-12: shifts of the branch — who ran which counter, and the cash count. */
export function ShiftsList() {
  const router = useRouter();
  const { activeBranch, can } = useSession();
  const screen = useListScreen<ShiftDto>({
    screen: "shifts.list",
    path: "/shifts",
    queryKey: (query) => shiftKeys.list({ ...query, branch: activeBranch?.id ?? null }),
    sort: "-openedAt",
    filters: { status: "all", from: "", to: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Shifts"
        description="Each cashier's shift at a counter: opening float, cash in and out, and the count at close."
        actions={
          can("report.cashier")
            ? [
                {
                  label: "Counter signals",
                  icon: ShieldAlert,
                  onSelect: () => router.push("/shifts/signals"),
                },
                {
                  label: "Rounding and change kept",
                  icon: Coins,
                  onSelect: () => router.push("/shifts/rounding"),
                },
              ]
            : []
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(shift) => shift.id}
        onOpen={(shift) => router.push(`/shifts/${shift.id}`)}
        caption="Shifts"
        exportName="shifts"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search shift number",
            }}
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "all",
                options: [
                  { value: "all", label: "Open or closed" },
                  { value: "open", label: "Open" },
                  { value: "closed", label: "Closed" },
                ],
                onChange: (status) => update({ status }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(shift) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{shift.number}</span>
              <ShiftStatusBadge shift={shift} />
            </div>
            <span className="text-sm">
              {shift.terminal.code} · {shift.cashier.name}
            </span>
            <span className="flex flex-wrap justify-between gap-x-2 text-sm text-muted-foreground">
              <span>{formatDateTime(shift.openedAt)}</span>
              <Variance value={shift.variancePaisa} />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Timer}
            title={screen.filtered ? "No shifts match" : "No shifts yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "A shift starts when a cashier opens a counter at the POS with the opening float."
            }
            action={
              screen.filtered ? (
                <Button variant="outline" onClick={screen.clearFilters}>
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        }
      />
    </>
  );
}

// Shift page ---------------------------------------------------------------------------------------

function Row({
  label,
  children,
  strong,
}: {
  label: string;
  children: ReactNode;
  strong?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-4 py-1 text-sm",
        strong && "border-t pt-2 font-semibold",
      )}
    >
      <span className={strong ? undefined : "text-muted-foreground"}>{label}</span>
      <span className="text-right">{children}</span>
    </div>
  );
}

/** X (mid-shift) or Z (end-of-shift) report, laid out for the screen and for print. */
function Report({ report }: { report: ShiftReportDto }) {
  const types = Object.entries(report.cash.byType) as [CashMovementType, number][];
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Sales</CardTitle>
        </CardHeader>
        <CardContent>
          <Row label="Bills">{report.sales.count.toLocaleString("en-US")}</Row>
          <Row label="Subtotal">
            <Money value={paisa(report.sales.subtotalPaisa)} />
          </Row>
          <Row label="Discounts">
            <Money value={paisa(-report.sales.discountPaisa)} />
          </Row>
          <Row label="Charges">
            <Money value={paisa(report.sales.chargesPaisa)} />
          </Row>
          <Row label="Rounding">
            <Money value={paisa(report.sales.roundingPaisa)} />
          </Row>
          <Row label="Total sales" strong>
            <Money value={paisa(report.sales.totalPaisa)} />
          </Row>
          <Row label="of which VAT">
            <Money value={paisa(report.sales.vatPaisa)} />
          </Row>
          <Row label="On credit">
            <Money value={paisa(report.sales.creditPaisa)} />
          </Row>
          <Row label="Paid with points">
            <Money value={paisa(report.sales.pointsRedeemedValuePaisa)} />
          </Row>
          <Row label={`Voids (${report.voids.count})`}>
            <Money value={paisa(report.voids.totalPaisa)} />
          </Row>
          <Row label={`Returns (${report.returns.count})`}>
            <Money value={paisa(report.returns.amountPaisa)} />
          </Row>
        </CardContent>
      </Card>
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Payments</CardTitle>
          </CardHeader>
          <CardContent>
            {report.payments.length === 0 ? (
              <p className="text-sm text-muted-foreground">No payments taken yet.</p>
            ) : (
              report.payments.map((payment) => (
                <Row
                  key={payment.method}
                  label={`${PAYMENT_METHOD_LABELS[payment.method]} (${payment.count})`}
                >
                  <Money value={paisa(payment.amountPaisa)} />
                </Row>
              ))
            )}
            {report.refunds.map((refund) => (
              <Row
                key={`refund-${refund.method}`}
                label={`Refunds · ${PAYMENT_METHOD_LABELS[refund.method]}`}
              >
                <Money value={paisa(-refund.amountPaisa)} />
              </Row>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Cash drawer</CardTitle>
          </CardHeader>
          <CardContent>
            {types.map(([type, amount]) => (
              <Row key={type} label={CASH_MOVEMENT_TYPE_LABELS[type]}>
                <Money value={paisa(amount)} />
              </Row>
            ))}
            <Row label="Expected in the drawer" strong>
              <Money value={paisa(report.cash.expectedPaisa)} />
            </Row>
            {report.cash.countedPaisa !== null ? (
              <>
                <Row label="Counted">
                  <Money value={paisa(report.cash.countedPaisa)} />
                </Row>
                <Row label="Over / short">
                  <Variance value={report.cash.variancePaisa} />
                </Row>
              </>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function ReportTab({ shift, kind }: { shift: ShiftDto; kind: "x" | "z" }) {
  const report = useQuery({
    queryKey: shiftKeys.report(shift.id, kind),
    queryFn: () => api.get<ShiftReportDto>(`/shifts/${shift.id}/${kind}-report`),
  });
  if (report.isPending) return <PageSkeleton />;
  if (report.isError)
    return <ErrorState error={report.error} onRetry={() => void report.refetch()} />;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {kind === "x"
            ? "X report: the shift so far; it stays open."
            : "Z report: kept with the closed shift."}{" "}
          Made {formatDateTime(report.data.generatedAt)}.
        </p>
        <span className="flex gap-2" data-print="hide">
          {kind === "x" ? (
            <Button variant="outline" size="sm" onClick={() => void report.refetch()}>
              Refresh
            </Button>
          ) : null}
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer aria-hidden />
            Print
          </Button>
        </span>
      </div>
      <Report report={report.data} />
    </div>
  );
}

function Movements({ shift }: { shift: ShiftDto }) {
  const movements = useQuery({
    queryKey: shiftKeys.movements(shift.id),
    queryFn: () => api.get<CashMovementDto[]>(`/shifts/${shift.id}/cash-movements`),
  });
  if (movements.isPending) return <PageSkeleton />;
  if (movements.isError)
    return <ErrorState error={movements.error} onRetry={() => void movements.refetch()} />;
  if (movements.data.length === 0)
    return (
      <EmptyState
        icon={Wallet}
        title="No cash movements"
        description="The opening float and every cash sale, refund and drop appear here."
      />
    );
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <caption className="sr-only">Cash movements</caption>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Time</TableHead>
            <TableHead>What</TableHead>
            <TableHead className="text-right">Amount</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {movements.data.map((movement) => (
            <TableRow key={movement.id}>
              <TableCell className="whitespace-nowrap tabular-nums">
                {formatDateTime(movement.createdAt)}
              </TableCell>
              <TableCell>
                <span className="flex min-w-40 flex-col">
                  <span>{CASH_MOVEMENT_TYPE_LABELS[movement.type]}</span>
                  <span className="text-xs text-muted-foreground">
                    {[movement.reason, movement.createdBy?.name].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </TableCell>
              <TableCell className="text-right">
                <Money value={paisa(movement.amountPaisa)} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function CloseDialog({ shift, onClose }: { shift: ShiftDto; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [counts, setCounts] = useState<Counts>({});
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Closing answers with the Z report (which carries the closed shift).
  const close = useMutation({
    mutationFn: () =>
      api.post<ShiftReportDto>(`/shifts/${shift.id}/close`, {
        denominations: Object.fromEntries(Object.entries(counts).filter(([, count]) => count > 0)),
        note: note.trim() || null,
      }),
    onSuccess: (report) => {
      // Show the closed shift at once (the X report tab goes away) and keep its Z report.
      queryClient.setQueryData(shiftKeys.detail(shift.id), report.shift);
      queryClient.setQueryData(shiftKeys.report(shift.id, "z"), report);
      queryClient.removeQueries({ queryKey: shiftKeys.report(shift.id, "x") });
      return queryClient.invalidateQueries({
        queryKey: shiftKeys.all,
        predicate: (query) => query.queryKey[1] !== "report",
      });
    },
  });
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        close.mutateAsync().then(
          (report) => {
            const variance = report.cash.variancePaisa ?? 0;
            toast.success(
              variance === 0
                ? "Shift closed; the drawer matches"
                : `Shift closed; ${variance < 0 ? "short" : "over"} by ${formatBDT(paisa(Math.abs(variance)))}`,
            );
            onClose();
          },
          (failure: unknown) => setError(errorMessage(failure)),
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Close {shift.number}</DialogTitle>
        <DialogDescription>
          Count the drawer note by note. What should be there is shown only after the count is saved
          (blind close).
        </DialogDescription>
      </DialogHeader>
      <FormError message={error} />
      <DenominationCount id="close-count" counts={counts} onChange={setCounts} />
      <Field id="close-note" label="Note">
        <Textarea
          id="close-note"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={500}
          rows={2}
        />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={close.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={close.isPending} aria-busy={close.isPending}>
          <Lock aria-hidden />
          {close.isPending
            ? "Closing…"
            : `Close with ${countsTotal(counts) > 0 ? "this count" : "an empty drawer"}`}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** POS-11, POS-12: one shift — cash movements, X report while open, Z report once closed. */
export function ShiftPage({ id }: { id: string }) {
  const { can, me } = useSession();
  const [closing, setClosing] = useState(false);
  const [closeKey, setCloseKey] = useState(0);
  const shift = useQuery({
    queryKey: shiftKeys.detail(id),
    queryFn: () => api.get<ShiftDto>(`/shifts/${id}`),
  });
  const crumbs = [{ label: "Shifts", href: "/shifts" }];
  if (shift.isPending || shift.isError)
    return (
      <>
        <PageHeader title="Shift" breadcrumbs={crumbs} />
        {shift.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={shift.error} onRetry={() => void shift.refetch()} />
        )}
      </>
    );
  const data = shift.data;
  const open = data.status === "open";
  const canClose =
    open && (can("shift.manage") || (can("shift.operate") && data.cashier.id === me.user.id));
  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.number}</span>}
        breadcrumbs={[...crumbs, { label: data.number }]}
        status={<ShiftStatusBadge shift={data} />}
        facts={[
          { label: "Counter", value: `${data.branch.code} · ${data.terminal.code}` },
          { label: "Cashier", value: data.cashier.name },
          { label: "Date", value: formatDate(data.businessDate) },
          { label: "Float", value: <Money value={paisa(data.openingFloatPaisa)} /> },
        ]}
        primaryAction={
          canClose ? (
            <Button
              onClick={() => {
                setCloseKey((key) => key + 1);
                setClosing(true);
              }}
            >
              <Lock aria-hidden />
              Close shift
            </Button>
          ) : undefined
        }
        tabs={[
          {
            value: "summary",
            label: "Summary",
            content: (
              <div className="flex flex-col gap-4">
                {open && data.cashier.id !== me.user.id && can("shift.manage") ? (
                  <Alert tone="info" title="Still open">
                    {data.cashier.name} is still on this shift. Close it only when they cannot, for
                    example at the end of the day; count the drawer with a witness.
                  </Alert>
                ) : null}
                <dl className="grid gap-x-6 gap-y-2 rounded-lg border p-4 text-sm sm:grid-cols-[auto_1fr]">
                  <dt className="text-muted-foreground">Opened</dt>
                  <dd>
                    {formatDateTime(data.openedAt)}
                    {data.openingNote ? ` — ${data.openingNote}` : ""}
                  </dd>
                  {data.closedAt ? (
                    <>
                      <dt className="text-muted-foreground">Closed</dt>
                      <dd>
                        {formatDateTime(data.closedAt)}
                        {data.closedBy ? ` by ${data.closedBy.name}` : ""}
                        {data.closeNote ? ` — ${data.closeNote}` : ""}
                      </dd>
                    </>
                  ) : null}
                  <dt className="text-muted-foreground">Expected cash</dt>
                  <dd>
                    {data.expectedCashPaisa === null ? (
                      "Shown after the close"
                    ) : (
                      <Money value={paisa(data.expectedCashPaisa)} />
                    )}
                  </dd>
                  <dt className="text-muted-foreground">Counted</dt>
                  <dd>
                    {data.countedCashPaisa === null ? (
                      "—"
                    ) : (
                      <Money value={paisa(data.countedCashPaisa)} />
                    )}
                  </dd>
                  <dt className="text-muted-foreground">Over / short</dt>
                  <dd>
                    <Variance value={data.variancePaisa} />
                  </dd>
                </dl>
                {data.denominations ? (
                  <div className="rounded-lg border p-4 text-sm">
                    <h3 className="mb-2 font-medium">Counted notes and coins</h3>
                    <ul className="grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-3">
                      {Object.entries(data.denominations)
                        .filter(([, count]) => count > 0)
                        .sort(([a], [b]) => Number(b) - Number(a))
                        .map(([key, count]) => (
                          <li key={key} className="flex justify-between tabular-nums">
                            <span>
                              ৳{key} × {count}
                            </span>
                          </li>
                        ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ),
          },
          { value: "cash", label: "Cash movements", content: <Movements shift={data} /> },
          ...(open && can("shift.view")
            ? [{ value: "x", label: "X report", content: <ReportTab shift={data} kind="x" /> }]
            : []),
          ...(!open
            ? [{ value: "z", label: "Z report", content: <ReportTab shift={data} kind="z" /> }]
            : []),
        ]}
        timeline={{ entityType: "shift", entityId: data.id }}
      />
      <Dialog open={closing} onOpenChange={setClosing}>
        <DialogContent className="sm:max-w-xl">
          <CloseDialog key={closeKey} shift={data} onClose={() => setClosing(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}
