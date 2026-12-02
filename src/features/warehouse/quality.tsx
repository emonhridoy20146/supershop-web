"use client";

import {
  formatQty,
  milliQty,
  QUALITY_RESULTS,
  uuidv7,
  type GoodsReceiptListItemDto,
  type MilliQty,
  type QualityCheckDto,
  type QualityResult,
  type QuarantineReleaseTo,
  type ReceiptQualityDto,
  type ReceiptQualityLineDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { ClipboardCheck, ShieldCheck, Unlock } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { itemName } from "@/features/inventory/stock-list";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  QUALITY_RESULT_EFFECTS,
  QUALITY_RESULT_LABELS,
  qualityStatus,
  stockLineText,
  useWarehouseMutation,
  warehouseKeys,
} from "./api";
import { WarehouseNav } from "./nav";

const isWeighed = (unitCode: string) => unitCode === "kg" || unitCode === "l";
const qty = (value: number, unit: string) => `${formatQty(milliQty(value))} ${unit}`;
const receiptLabel = (receipt: { number: string | null }) => receipt.number ?? "Draft receipt";

/** WMS-09: ends a quarantine — back to stock (a put-away follows) or to damaged goods. */
function ReleaseForm({ check, onDone }: { check: QualityCheckDto; onDone: () => void }) {
  const mutation = useWarehouseMutation<QualityCheckDto>();
  const [to, setTo] = useState<QuarantineReleaseTo | "">("");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const problems: Record<string, string> = {};
  if (!to) problems.to = "Choose where the goods go";
  if (!note.trim()) problems.note = "Say what was found";
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length > 0) return;
        mutation.mutate(
          {
            method: "post",
            path: `/quality-checks/${check.id}/release`,
            body: { to, note: note.trim() },
          },
          {
            onSuccess: () => {
              toast.success(to === "stock" ? "Released to stock" : "Moved to damaged goods");
              onDone();
            },
          },
        );
      }}
    >
      <Field id="release-to" label="Release to" required error={tried ? problems.to : undefined}>
        <SelectControl
          id="release-to"
          value={to}
          onChange={(value) => setTo(value as QuarantineReleaseTo)}
          placeholder="Choose"
          invalid={Boolean(tried && problems.to)}
          options={[
            { value: "stock", label: "Stock — back to the receiving location" },
            { value: "damaged", label: "Damaged goods" },
          ]}
        />
      </Field>
      {to === "stock" ? (
        <p className="text-sm text-muted-foreground">
          If that location is laid out in bins, a put-away task is made for the units.
        </p>
      ) : null}
      <Field
        id="release-note"
        label="What was found"
        required
        error={tried ? problems.note : undefined}
      >
        <Textarea
          id="release-note"
          value={note}
          maxLength={500}
          aria-invalid={Boolean(tried && problems.note) || undefined}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          <Unlock aria-hidden />
          Release
        </Button>
      </DialogFooter>
    </form>
  );
}

/** One check: what, how much, the result and why; release it while quarantined. */
function CheckDialog({ check, onDone }: { check: QualityCheckDto; onDone: () => void }) {
  const { can } = useSession();
  const state = qualityStatus(check);
  const releasable = check.result === "quarantine" && !check.releasedAt && can("quality.release");
  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{stockLineText(check)}</DialogTitle>
        <DialogDescription>
          {qty(check.qtyMilli, check.variant.unitCode)} from {receiptLabel(check.goodsReceipt)},
          line {check.lineNo}
        </DialogDescription>
      </DialogHeader>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Result</dt>
        <dd>
          <StatusBadge status={state.status} label={state.label} />
        </dd>
        {check.reason ? (
          <>
            <dt className="text-muted-foreground">Why</dt>
            <dd>{check.reason}</dd>
          </>
        ) : null}
        <dt className="text-muted-foreground">Checked</dt>
        <dd>
          {check.checkedBy.name}, {formatDateTime(check.checkedAt)}
        </dd>
        {check.releasedAt ? (
          <>
            <dt className="text-muted-foreground">Released</dt>
            <dd>
              {check.releasedBy?.name ?? "—"}, {formatDateTime(check.releasedAt)}
              {check.releaseNote ? ` — ${check.releaseNote}` : ""}
            </dd>
          </>
        ) : null}
      </dl>
      {releasable ? (
        <ReleaseForm check={check} onDone={onDone} />
      ) : (
        <DialogFooter>
          <Button variant="outline" asChild>
            <Link href={`/warehouse/quality/receipts/${check.goodsReceipt.id}`}>
              Open the receipt&apos;s checks
            </Link>
          </Button>
          <Button type="button" variant="outline" onClick={onDone}>
            Close
          </Button>
        </DialogFooter>
      )}
    </div>
  );
}

/** Finds a posted receipt to check, by number or supplier. */
function PickReceipt({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const [receipt, setReceipt] = useState<GoodsReceiptListItemDto | null>(null);
  const search = async (q: string) =>
    (
      await api.list<GoodsReceiptListItemDto>("/goods-receipts", {
        query: { status: "posted", q, pageSize: 20, sort: "-businessDate" },
      })
    ).data;
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (receipt) router.push(`/warehouse/quality/receipts/${receipt.id}`);
      }}
    >
      <DialogHeader>
        <DialogTitle>Check a receipt</DialogTitle>
        <DialogDescription>
          Choose a posted goods receipt to record what passed, failed or needs a closer look.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="quality-receipt" className="text-sm font-medium">
          Receipt
        </label>
        <EntityPicker<GoodsReceiptListItemDto>
          id="quality-receipt"
          value={receipt}
          onChange={setReceipt}
          search={search}
          getKey={(entry) => entry.id}
          renderOption={(entry) => (
            <span className="flex flex-col">
              <span className="font-mono">{receiptLabel(entry)}</span>
              <span className="text-xs text-muted-foreground">
                {entry.supplier.name} · {formatDate(entry.businessDate)}
              </span>
            </span>
          )}
          renderValue={(entry) => `${receiptLabel(entry)} · ${entry.supplier.name}`}
          placeholder="Receipt number or supplier"
          queryKey={["purchasing", "receipt-search", "posted"]}
        />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={!receipt}>
          <ClipboardCheck aria-hidden />
          Open
        </Button>
      </DialogFooter>
    </form>
  );
}

/** WMS-09: quality checks of the active branch, and the quarantines waiting for a decision. */
export function QualityScreen() {
  const { can, activeBranch } = useSession();
  const [dialog, setDialog] = useState<
    { kind: "check"; check: QualityCheckDto } | { kind: "pick" } | null
  >(null);
  const screen = useListScreen<QualityCheckDto>({
    screen: "warehouse.quality",
    path: "/quality-checks",
    queryKey: (query) => warehouseKeys.quality({ ...query, branch: activeBranch?.id ?? null }),
    sort: "-checkedAt",
    filters: { result: "", openQuarantine: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<QualityCheckDto>[] = [
    {
      id: "receipt",
      header: "Receipt",
      cell: ({ row }) => (
        <Link
          href={`/warehouse/quality/receipts/${row.original.goodsReceipt.id}`}
          className="font-mono hover:underline"
        >
          {receiptLabel(row.original.goodsReceipt)}
        </Link>
      ),
      meta: { label: "Receipt", csv: (check) => check.goodsReceipt.number ?? "" },
    },
    {
      id: "item",
      header: "Product",
      cell: ({ row }) => <span className="font-medium">{stockLineText(row.original)}</span>,
      meta: { label: "Product", csv: (check) => stockLineText(check) },
    },
    {
      id: "qty",
      header: "Qty",
      cell: ({ row }) => (
        <span className="tabular-nums">
          {qty(row.original.qtyMilli, row.original.variant.unitCode)}
        </span>
      ),
      meta: { label: "Qty", align: "right", csv: (check) => check.qtyMilli / 1000 },
    },
    {
      id: "result",
      header: "Result",
      cell: ({ row }) => {
        const style = qualityStatus(row.original);
        return <StatusBadge status={style.status} label={style.label} />;
      },
      meta: { label: "Result", csv: (check) => qualityStatus(check).label },
    },
    {
      id: "reason",
      header: "Why",
      cell: ({ row }) => (
        <span className="line-clamp-2 text-muted-foreground">{row.original.reason ?? "—"}</span>
      ),
      meta: { label: "Why", lowPriority: true, csv: (check) => check.reason ?? "" },
    },
    {
      id: "checkedAt",
      header: "Checked",
      cell: ({ row }) => (
        <span className="flex flex-col">
          <span>{formatDateTime(row.original.checkedAt)}</span>
          <span className="text-xs text-muted-foreground">{row.original.checkedBy.name}</span>
        </span>
      ),
      meta: {
        label: "Checked",
        sortField: "checkedAt",
        lowPriority: true,
        csv: (check) => check.checkedAt,
      },
    },
  ];
  return (
    <>
      <PageHeader
        title="Warehouse"
        description="Goods are checked after the receipt is posted: accepted, rejected to damaged goods, or held in quarantine until released."
        primaryAction={
          can("quality.check") ? (
            <Button onClick={() => setDialog({ kind: "pick" })}>
              <ClipboardCheck aria-hidden />
              Check a receipt
            </Button>
          ) : undefined
        }
      />
      <WarehouseNav />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(check) => check.id}
        onOpen={(check) => setDialog({ kind: "check", check })}
        caption="Quality checks"
        exportName="quality-checks"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "result",
                label: "Result",
                value: state.filters.result || "any",
                options: [
                  { value: "any", label: "Any result" },
                  { value: "accept", label: "Accepted" },
                  { value: "reject", label: "Rejected" },
                  { value: "quarantine", label: "Quarantined" },
                ],
                onChange: (value) => update({ result: value === "any" ? "" : value }),
              },
              {
                key: "openQuarantine",
                label: "Quarantine",
                value: state.filters.openQuarantine || "any",
                options: [
                  { value: "any", label: "Released or not" },
                  { value: "true", label: "Waiting for release" },
                ],
                onChange: (value) => update({ openQuarantine: value === "any" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(check) => {
          const style = qualityStatus(check);
          return (
            <div className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium">{stockLineText(check)}</span>
                <StatusBadge status={style.status} label={style.label} />
              </div>
              <span className="text-sm tabular-nums">
                {qty(check.qtyMilli, check.variant.unitCode)} · {receiptLabel(check.goodsReceipt)}
              </span>
              <span className="text-sm text-muted-foreground">
                {check.checkedBy.name}, {formatDateTime(check.checkedAt)}
              </span>
            </div>
          );
        }}
        empty={
          <EmptyState
            icon={ShieldCheck}
            title={state.filters.openQuarantine ? "Nothing in quarantine" : "No quality checks"}
            description="Checks recorded against posted goods receipts appear here."
          />
        }
      />
      <Dialog open={dialog !== null} onOpenChange={(open) => (open ? null : setDialog(null))}>
        <DialogContent>
          {dialog?.kind === "check" ? (
            <CheckDialog check={dialog.check} onDone={() => setDialog(null)} />
          ) : null}
          {dialog?.kind === "pick" ? <PickReceipt onDone={() => setDialog(null)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** WMS-09: records the result for part (or all) of a receipt line's unchecked units. */
function RecordCheckForm({ line, onDone }: { line: ReceiptQualityLineDto; onDone: () => void }) {
  const mutation = useWarehouseMutation<QualityCheckDto>();
  const [id] = useState(() => uuidv7());
  const [result, setResult] = useState<QualityResult>("accept");
  const [amount, setAmount] = useState<MilliQty | null>(milliQty(line.uncheckedMilli));
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const problems: Record<string, string> = {};
  if (amount === null || amount <= 0) problems.qty = "Enter how much";
  else if (amount > line.uncheckedMilli)
    problems.qty = `At most ${formatQty(milliQty(line.uncheckedMilli))} is left to check`;
  if (result !== "accept" && !reason.trim()) problems.reason = "Say what is wrong with the goods";
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length > 0) return;
        mutation.mutate(
          {
            method: "post",
            path: "/quality-checks",
            body: {
              id,
              goodsReceiptItemId: line.goodsReceiptItemId,
              result,
              qtyMilli: amount,
              reason: reason.trim() || null,
            },
          },
          {
            onSuccess: () => {
              toast.success("Check recorded");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>
          Check line {line.lineNo}: {itemName(line.variant)}
        </DialogTitle>
        <DialogDescription>
          {qty(line.uncheckedMilli, line.variant.unitCode)} of{" "}
          {qty(line.receivedMilli, line.variant.unitCode)} still unchecked. Record each result
          separately — for example 46 accepted, then 4 rejected.
        </DialogDescription>
      </DialogHeader>
      <Field id="check-result" label="Result" required hint={QUALITY_RESULT_EFFECTS[result]}>
        <SelectControl
          id="check-result"
          value={result}
          onChange={(value) => setResult(value as QualityResult)}
          placeholder="Result"
          options={QUALITY_RESULTS.map((value) => ({
            value,
            label: QUALITY_RESULT_LABELS[value],
          }))}
        />
      </Field>
      <Field id="check-qty" label="How much" required error={tried ? problems.qty : undefined}>
        <QtyInput
          id="check-qty"
          value={amount}
          onChange={setAmount}
          unit={line.variant.unitCode}
          allowsFraction={isWeighed(line.variant.unitCode)}
        />
      </Field>
      <Field
        id="check-reason"
        label="Why"
        required={result !== "accept"}
        error={tried ? problems.reason : undefined}
      >
        <Textarea
          id="check-reason"
          value={reason}
          maxLength={500}
          placeholder={result === "accept" ? "Optional" : "Torn bags, wrong expiry, smell…"}
          aria-invalid={Boolean(tried && problems.reason) || undefined}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          <ClipboardCheck aria-hidden />
          Record
        </Button>
      </DialogFooter>
    </form>
  );
}

function LineCounts({ line }: { line: ReceiptQualityLineDto }) {
  const unit = line.variant.unitCode;
  const parts = [
    { label: "Received", value: line.receivedMilli },
    { label: "Accepted", value: line.acceptedMilli },
    { label: "Rejected", value: line.rejectedMilli },
    { label: "Quarantined", value: line.quarantinedMilli },
    { label: "Unchecked", value: line.uncheckedMilli },
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-5">
      {parts.map((part) => (
        <div key={part.label} className="flex flex-col">
          <dt className="text-xs text-muted-foreground">{part.label}</dt>
          <dd className="tabular-nums">{qty(part.value, unit)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** WMS-09: one receipt's lines, how much of each is checked, and every check recorded. */
export function ReceiptQualityPage({ id }: { id: string }) {
  const { can } = useSession();
  const router = useRouter();
  const summary = useQuery({
    queryKey: warehouseKeys.receiptQuality(id),
    queryFn: () => api.get<ReceiptQualityDto>(`/quality-checks/receipts/${encodeURIComponent(id)}`),
  });
  const checks = useQuery({
    queryKey: warehouseKeys.quality({ goodsReceiptId: id, every: true }),
    queryFn: () =>
      api.list<QualityCheckDto>("/quality-checks", {
        query: { goodsReceiptId: id, pageSize: 100, sort: "-checkedAt" },
      }),
  });
  const [dialog, setDialog] = useState<
    { kind: "line"; line: ReceiptQualityLineDto } | { kind: "check"; check: QualityCheckDto } | null
  >(null);
  const crumbs = [{ label: "Quality checks", href: "/warehouse/quality" }];
  if (summary.isPending || summary.isError)
    return (
      <>
        <PageHeader title="Receipt quality check" breadcrumbs={crumbs} />
        {summary.isPending ? (
          <PageSkeleton rows={4} />
        ) : (
          <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />
        )}
      </>
    );
  const data = summary.data;
  const record = can("quality.check");
  const unchecked = data.lines.filter((line) => line.uncheckedMilli > 0).length;
  return (
    <>
      <PageHeader
        title={`Quality check · ${receiptLabel(data.goodsReceipt)}`}
        breadcrumbs={[...crumbs, { label: receiptLabel(data.goodsReceipt) }]}
        description={
          unchecked === 0
            ? "Every line is checked."
            : `${unchecked} line${unchecked === 1 ? "" : "s"} still to check.`
        }
        actions={[
          {
            label: "Open the receipt",
            icon: ClipboardCheck,
            onSelect: () => router.push(`/purchasing/receipts/${data.goodsReceipt.id}`),
          },
        ]}
      />
      <section aria-labelledby="quality-lines" className="flex flex-col gap-3">
        <h2 id="quality-lines" className="text-base font-semibold">
          Lines
        </h2>
        {data.lines.length === 0 ? (
          <EmptyState icon={ClipboardCheck} title="This receipt has no lines" />
        ) : (
          <ul className="flex flex-col gap-3">
            {data.lines.map((line) => (
              <li key={line.goodsReceiptItemId}>
                <Card>
                  <CardContent className="flex flex-col gap-3 pt-4 sm:flex-row sm:items-center sm:pt-6">
                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                      <span className="font-medium">
                        {line.lineNo}. {itemName(line.variant)}
                      </span>
                      <LineCounts line={line} />
                    </div>
                    {record && line.uncheckedMilli > 0 ? (
                      <Button variant="outline" onClick={() => setDialog({ kind: "line", line })}>
                        <ClipboardCheck aria-hidden />
                        Record check
                        <span className="sr-only"> for line {line.lineNo}</span>
                      </Button>
                    ) : line.uncheckedMilli === 0 ? (
                      <span className="self-start sm:self-center">
                        <StatusBadge status="completed" label="Checked" />
                      </span>
                    ) : null}
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="quality-history" className="mt-8 flex flex-col gap-3">
        <h2 id="quality-history" className="text-base font-semibold">
          Checks recorded
        </h2>
        {checks.isPending ? (
          <PageSkeleton rows={2} />
        ) : checks.isError ? (
          <ErrorState error={checks.error} onRetry={() => void checks.refetch()} />
        ) : checks.data.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">No checks recorded yet.</p>
        ) : (
          <ul className="flex flex-col divide-y rounded-md border">
            {checks.data.data.map((check) => {
              const style = qualityStatus(check);
              return (
                <li key={check.id}>
                  <button
                    type="button"
                    className="flex w-full flex-col gap-1 px-4 py-3 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring sm:flex-row sm:items-center sm:gap-4"
                    onClick={() => setDialog({ kind: "check", check })}
                  >
                    <span className="flex-1">
                      Line {check.lineNo}: {qty(check.qtyMilli, check.variant.unitCode)}
                      {check.reason ? (
                        <span className="text-muted-foreground"> — {check.reason}</span>
                      ) : null}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {check.checkedBy.name}, {formatDateTime(check.checkedAt)}
                    </span>
                    <span className="self-start sm:self-center">
                      <StatusBadge status={style.status} label={style.label} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <Dialog open={dialog !== null} onOpenChange={(open) => (open ? null : setDialog(null))}>
        <DialogContent>
          {dialog?.kind === "line" ? (
            <RecordCheckForm line={dialog.line} onDone={() => setDialog(null)} />
          ) : null}
          {dialog?.kind === "check" ? (
            <CheckDialog check={dialog.check} onDone={() => setDialog(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
