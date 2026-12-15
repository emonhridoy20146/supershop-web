"use client";

import {
  businessDateOf,
  lineAmount,
  milliQty,
  paisa,
  PURCHASE_RETURN_REASON_LABELS,
  PURCHASE_RETURN_REASONS,
  uuidv7,
  type CatalogSearchResultDto,
  type GoodsReceiptDto,
  type GoodsReceiptListItemDto,
  type MilliQty,
  type Paisa,
  type PurchaseReturnDto,
  type PurchaseReturnReason,
  type PurchaseReturnStatus,
  type SupplierListItemDto,
  type SupplierRefDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { FileWarning, Pencil, Plus, Send, Trash2, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker, CREATE_SUPPLIER } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money, Qty } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { useFractionUnits, useLocations, useVariantStock } from "@/features/inventory/api";
import { itemRefOf, searchResultName, type ItemRef } from "@/features/inventory/line-items";
import { itemName } from "@/features/inventory/item-name";
import { serialsRefusal, useSerialPrompt } from "@/features/serials/serial-prompt";
import { errorMessage, isStale } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { searchCatalog } from "@/features/suppliers/api";
import { ApiError, api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { purchasingKeys, usePurchasingMutation } from "./api";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

export function ReturnStatusBadge({ status }: { status: PurchaseReturnStatus }) {
  return status === "posted" ? (
    <StatusBadge status="posted" label="Posted" />
  ) : (
    <StatusBadge status="draft" label="Draft" />
  );
}

const returnNumber = (entry: { number: string | null }) => entry.number ?? "Draft";

const columns: ColumnDef<PurchaseReturnDto>[] = [
  {
    id: "number",
    header: "Return",
    cell: ({ row }) => (
      <Link
        href={`/purchasing/returns/${row.original.id}`}
        className="font-mono font-medium hover:underline"
      >
        {returnNumber(row.original)}
      </Link>
    ),
    meta: { label: "Return", sortField: "number", csv: (entry) => entry.number ?? "" },
  },
  {
    id: "supplier",
    header: "Supplier",
    cell: ({ row }) => <span className="font-medium">{row.original.supplier.name}</span>,
    meta: { label: "Supplier", csv: (entry) => entry.supplier.name },
  },
  {
    id: "reason",
    header: "Reason",
    cell: ({ row }) => PURCHASE_RETURN_REASON_LABELS[row.original.reason],
    meta: { label: "Reason", csv: (entry) => PURCHASE_RETURN_REASON_LABELS[entry.reason] },
  },
  {
    id: "receipt",
    header: "Receipt",
    cell: ({ row }) =>
      row.original.goodsReceipt ? (
        <Link
          href={`/purchasing/receipts/${row.original.goodsReceipt.id}`}
          className="font-mono hover:underline"
        >
          {returnNumber(row.original.goodsReceipt)}
        </Link>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
    meta: {
      label: "Receipt",
      lowPriority: true,
      csv: (entry) => entry.goodsReceipt?.number ?? "",
    },
  },
  {
    id: "businessDate",
    header: "Date",
    cell: ({ row }) => (
      <span className="whitespace-nowrap tabular-nums">
        {formatDate(row.original.businessDate)}
      </span>
    ),
    meta: { label: "Date", sortField: "businessDate", csv: (entry) => entry.businessDate },
  },
  {
    id: "total",
    header: "Credit",
    cell: ({ row }) =>
      row.original.totalPaisa == null ? "—" : <Money value={paisa(row.original.totalPaisa)} />,
    meta: { label: "Credit", align: "right", csv: (entry) => entry.totalPaisa ?? "" },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <ReturnStatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (entry) => entry.status },
  },
];

/** PUR-07: goods sent back to suppliers. */
export function PurchaseReturnsList() {
  const router = useRouter();
  const { can, activeBranch } = useSession();
  const screen = useListScreen<PurchaseReturnDto>({
    screen: "purchasing.returns",
    path: "/purchase-returns",
    queryKey: (query) =>
      purchasingKeys.documents("returns", { ...query, branch: activeBranch?.id ?? null }),
    sort: "-createdAt",
    filters: { status: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const addButton = can("purchase_return.create") ? (
    <Button asChild>
      <Link href="/purchasing/returns/new">
        <Plus aria-hidden />
        New return
      </Link>
    </Button>
  ) : undefined;

  return (
    <>
      <PageHeader
        title="Purchase returns"
        description="Damaged, expired or wrong goods sent back; the supplier's balance is credited when a return is posted."
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        onOpen={(entry) => router.push(`/purchasing/returns/${entry.id}`)}
        caption="Purchase returns"
        exportName="purchase-returns"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search number or supplier",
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
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  { value: "draft", label: "Draft" },
                  { value: "posted", label: "Posted" },
                ],
                onChange: (status) => update({ status }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(entry) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{returnNumber(entry)}</span>
              <ReturnStatusBadge status={entry.status} />
            </div>
            <span className="text-sm font-medium">{entry.supplier.name}</span>
            <span className="flex flex-wrap justify-between gap-x-2 text-sm text-muted-foreground">
              <span>
                {PURCHASE_RETURN_REASON_LABELS[entry.reason]} · {formatDate(entry.businessDate)}
              </span>
              {entry.totalPaisa == null ? null : (
                <Money value={paisa(entry.totalPaisa)} className="text-foreground" />
              )}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Undo2}
            title={screen.filtered ? "No returns match" : "No purchase returns yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Send damaged, expired or wrong goods back to the supplier, ideally from the receipt they came on."
            }
            action={
              screen.filtered ? (
                <Button variant="outline" onClick={screen.clearFilters}>
                  Clear filters
                </Button>
              ) : (
                addButton
              )
            }
          />
        }
      />
    </>
  );
}

// Form -------------------------------------------------------------------------------------------

interface ReturnLine {
  readonly key: string;
  readonly item: ItemRef;
  readonly goodsReceiptItemId: string | null;
  /** What is left to return of the receipt line (received + free − returned). */
  readonly returnableMilli: number | null;
  readonly batchLabel: string | null;
  /** A specific batch; "" for the delivery's batch or FEFO. */
  readonly batchId: string;
  readonly qty: MilliQty | null;
  /** What the supplier credits per unit; null for the default (billed or last cost). */
  readonly cost: Paisa | null;
}

const searchSuppliers = async (q: string) =>
  (
    await api.list<SupplierListItemDto>("/suppliers", {
      query: { q, status: "active", pageSize: 20, sort: "name" },
    })
  ).data;

function linesFromReceipt(
  receipt: GoodsReceiptDto,
  allowsFraction: (unitCode: string) => boolean,
  previous: readonly ReturnLine[] = [],
): ReturnLine[] {
  return receipt.lines
    .map((line) => {
      const kept = previous.find((entry) => entry.goodsReceiptItemId === line.id);
      return {
        key: line.id,
        item: {
          variantId: line.variant.id,
          sku: line.variant.sku,
          name: itemName(line.variant),
          unitCode: line.variant.unitCode,
          allowsFraction: allowsFraction(line.variant.unitCode),
        },
        goodsReceiptItemId: line.id,
        returnableMilli: line.qtyMilli + line.freeQtyMilli - line.returnedMilli,
        batchLabel: [line.batchNo, line.expiryDate ? `exp ${formatDate(line.expiryDate)}` : null]
          .filter(Boolean)
          .join(" · "),
        batchId: kept?.batchId ?? "",
        qty: kept?.qty ?? null,
        cost: kept?.cost ?? null,
      };
    })
    .filter((line) => line.returnableMilli > 0 || line.qty !== null);
}

function BatchSelect({
  line,
  onChange,
}: {
  line: ReturnLine;
  onChange: (batchId: string) => void;
}) {
  const { activeBranch } = useSession();
  const stock = useVariantStock(line.item.variantId, activeBranch?.id ?? null);
  const batches = (stock.data?.batches ?? []).filter((batch) => batch.onHandMilli > 0);
  return (
    <SelectControl
      id={`batch-${line.key}`}
      ariaLabel={`Batch of ${line.item.sku}`}
      value={line.batchId}
      onChange={onChange}
      placeholder={line.goodsReceiptItemId ? "Batch of the delivery" : "Oldest expiry first"}
      noneLabel={line.goodsReceiptItemId ? "Batch of the delivery" : "Oldest expiry first"}
      options={batches.map((batch) => ({
        value: batch.id,
        label: `${batch.batchNo ?? "No batch no."}${batch.expiryDate ? ` · exp ${formatDate(batch.expiryDate)}` : ""}${batch.expired ? " (expired)" : ""}`,
      }))}
      disabled={stock.isPending}
    />
  );
}

function PurchaseReturnForm({
  current,
  receipt,
}: {
  current?: PurchaseReturnDto;
  receipt?: GoodsReceiptDto;
}) {
  const router = useRouter();
  const { activeBranch } = useSession();
  const allowsFraction = useFractionUnits();
  const locations = useLocations(activeBranch?.id ?? null);
  const mutation = usePurchasingMutation();
  const [id] = useState(() => current?.id ?? uuidv7());
  const [supplier, setSupplier] = useState<SupplierRefDto | null>(
    current?.supplier ?? receipt?.supplier ?? null,
  );
  const [receiptId, setReceiptId] = useState(current?.goodsReceipt?.id ?? receipt?.id ?? "");
  const [reason, setReason] = useState<PurchaseReturnReason>(current?.reason ?? "damaged");
  const [businessDate, setBusinessDate] = useState(
    current?.businessDate ?? businessDateOf(new Date()),
  );
  const [locationId, setLocationId] = useState(current?.location.id ?? "");
  const [notes, setNotes] = useState(current?.notes ?? "");
  const [lines, setLines] = useState<ReturnLine[]>(() => {
    const saved: ReturnLine[] = (current?.lines ?? []).map((line) => ({
      key: line.goodsReceiptItemId ?? line.id,
      item: {
        variantId: line.variant.id,
        sku: line.variant.sku,
        name: itemName(line.variant),
        unitCode: line.variant.unitCode,
        allowsFraction: allowsFraction(line.variant.unitCode),
      },
      goodsReceiptItemId: line.goodsReceiptItemId,
      returnableMilli: null,
      batchLabel: null,
      batchId: line.batch?.id ?? "",
      qty: milliQty(line.qtyMilli),
      cost: line.costPaisa === undefined ? null : paisa(line.costPaisa),
    }));
    return receipt ? linesFromReceipt(receipt, allowsFraction, saved) : saved;
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [saved, setSaved] = useState(false);
  const today = businessDateOf(new Date());
  const receipts = useQuery({
    queryKey: purchasingKeys.documents("receipts", { posted: supplier?.id ?? null }),
    queryFn: async () =>
      (
        await api.list<GoodsReceiptListItemDto>("/goods-receipts", {
          query: {
            supplierId: supplier?.id,
            status: "posted",
            pageSize: 100,
            sort: "-businessDate",
          },
        })
      ).data,
    enabled: supplier !== null && !current,
  });
  const againstReceipt = receiptId !== "";
  const setLine = (key: string, patch: Partial<ReturnLine>) => {
    setTouched(true);
    setLines((all) => all.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  };

  const chooseReceipt = (value: string) => {
    setTouched(true);
    setReceiptId(value);
    if (!value) {
      setLines([]);
      return;
    }
    void api
      .get<GoodsReceiptDto>(`/goods-receipts/${value}`)
      .then((picked) => setLines(linesFromReceipt(picked, allowsFraction)))
      .catch((error: unknown) => toast.error(errorMessage(error)));
  };

  const add = (result: CatalogSearchResultDto | null) => {
    if (!result) return;
    if (lines.some((line) => line.item.variantId === result.variantId)) {
      toast.info(`${result.sku} is already on the return`);
      return;
    }
    setTouched(true);
    setLines((all) => [
      ...all,
      {
        key: result.variantId,
        item: itemRefOf(result),
        goodsReceiptItemId: null,
        returnableMilli: null,
        batchLabel: null,
        batchId: "",
        qty: null,
        cost: null,
      },
    ]);
  };

  const submit = () => {
    const sending = lines.filter((line) => line.qty !== null && line.qty > 0);
    const problems: Record<string, string> = {};
    if (!supplier) problems.supplierId = "Choose the supplier";
    if (sending.length === 0)
      problems.lines = againstReceipt
        ? "Enter what goes back on at least one line"
        : "Add at least one item";
    for (const line of lines) {
      if (!againstReceipt && (line.qty === null || line.qty <= 0))
        problems[`qtyMilli-${line.key}`] = "Enter a quantity";
      if (line.returnableMilli !== null && line.qty !== null && line.qty > line.returnableMilli)
        problems[`qtyMilli-${line.key}`] = "More than is left of this delivery";
    }
    if (businessDate > today) problems.businessDate = "Not in the future";
    setErrors(problems);
    if (Object.values(problems).some(Boolean) || !supplier) {
      setFormError("Check the highlighted fields");
      return;
    }
    setFormError(null);
    const body = {
      reason,
      businessDate,
      locationId: locationId || null,
      notes: notes.trim() || null,
      lines: sending.map((line) => ({
        variantId: line.item.variantId,
        goodsReceiptItemId: line.goodsReceiptItemId,
        batchId: line.batchId || null,
        qtyMilli: line.qty ?? 0,
        ...(line.cost === null ? {} : { costPaisa: line.cost }),
      })),
    };
    mutation.mutate(
      current
        ? {
            method: "patch",
            path: `/purchase-returns/${current.id}`,
            body: { ...body, ifUnmodifiedSince: current.updatedAt },
          }
        : {
            method: "post",
            path: "/purchase-returns",
            body: { id, supplierId: supplier.id, goodsReceiptId: receiptId || null, ...body },
          },
      {
        onSuccess: () => {
          setSaved(true);
          toast.success(current ? "Draft saved" : "Return saved as a draft");
          router.push(`/purchasing/returns/${id}`);
        },
        onError: (error) => {
          const fieldErrors: Record<string, string> = {};
          if (error instanceof ApiError) {
            for (const issue of error.fieldErrors) {
              const match = /^lines\.(\d+)\.(\w+)/.exec(issue.path);
              const line = match ? sending[Number(match[1])] : undefined;
              if (match && line) {
                const field =
                  match[2] === "costPaisa" || match[2] === "lineTotalPaisa"
                    ? "costPaisa"
                    : match[2] === "batchId"
                      ? "batchId"
                      : "qtyMilli";
                fieldErrors[`${field}-${line.key}`] = issue.message;
              } else fieldErrors[issue.path] = issue.message;
            }
          }
          setErrors((all) => ({ ...all, ...fieldErrors }));
          setFormError(
            isStale(error)
              ? "Someone else changed this draft. Reload the page and try again."
              : errorMessage(error),
          );
        },
      },
    );
  };

  const receiptOptions = [
    ...(receipts.data ?? []).map((entry) => ({
      value: entry.id,
      label: `${returnNumber(entry)} · ${formatDate(entry.businessDate)}${entry.supplierInvoiceNo ? ` · bill ${entry.supplierInvoiceNo}` : ""}`,
    })),
    ...(receiptId && !(receipts.data ?? []).some((entry) => entry.id === receiptId)
      ? [{ value: receiptId, label: receipt?.number ?? current?.goodsReceipt?.number ?? "Receipt" }]
      : []),
  ];

  return (
    <FormLayout
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      dirty={touched && !saved}
      pending={mutation.isPending}
      submitLabel={current ? "Save draft" : "Save as draft"}
      onCancel={() =>
        router.push(current ? `/purchasing/returns/${current.id}` : "/purchasing/returns")
      }
      error={<FormError message={formError} />}
      stickyActions
    >
      <FormSection
        title="Return"
        description="Goods leave stock and the supplier's balance is credited when the return is posted."
      >
        <Field id="pr-supplier" label="Supplier" required error={errors.supplierId}>
          <EntityPicker<SupplierListItemDto | SupplierRefDto>
            create={CREATE_SUPPLIER}
            id="pr-supplier"
            value={supplier}
            onChange={(value) => {
              setTouched(true);
              setErrors((all) => ({ ...all, supplierId: "" }));
              setSupplier(value ? { id: value.id, code: value.code, name: value.name } : null);
              setReceiptId("");
              setLines([]);
            }}
            search={searchSuppliers}
            getKey={(value) => value.id}
            renderOption={(value) => (
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{value.name}</span>
                <span className="font-mono text-xs text-muted-foreground">{value.code}</span>
              </span>
            )}
            renderValue={(value) => `${value.code} · ${value.name}`}
            placeholder="Search suppliers"
            queryKey={["suppliers", "picker"]}
            invalid={Boolean(errors.supplierId)}
            disabled={current !== undefined}
          />
        </Field>
        <Field
          id="pr-receipt"
          label="From goods receipt"
          hint={
            current
              ? "Fixed once the draft is saved"
              : "Returning from the delivery limits each line to what came and credits what was billed"
          }
          error={errors.goodsReceiptId}
        >
          <SelectControl
            id="pr-receipt"
            value={receiptId}
            onChange={chooseReceipt}
            placeholder={receipts.isFetching ? "Loading receipts…" : "Not from a receipt"}
            noneLabel="Not from a receipt"
            options={receiptOptions}
            disabled={current !== undefined || !supplier}
          />
        </Field>
        <Field id="pr-reason" label="Reason" required>
          <SelectControl
            id="pr-reason"
            value={reason}
            onChange={(value) => {
              setTouched(true);
              setReason(value as PurchaseReturnReason);
            }}
            placeholder="Reason"
            options={PURCHASE_RETURN_REASONS.map((value) => ({
              value,
              label: PURCHASE_RETURN_REASON_LABELS[value],
            }))}
          />
        </Field>
        <Field id="pr-date" label="Returned on" required error={errors.businessDate}>
          <Input
            id="pr-date"
            type="date"
            max={today}
            value={businessDate}
            onChange={(event) => {
              setTouched(true);
              setBusinessDate(event.target.value);
            }}
            aria-invalid={errors.businessDate ? true : undefined}
          />
        </Field>
        <Field id="pr-location" label="Taken from" error={errors.locationId}>
          <WithQuickCreate
            entity="location"
            onCreated={(created) => {
              const value = created.id;
              setTouched(true);
              setLocationId(value);
            }}
          >
            <SelectControl
              id="pr-location"
              value={locationId}
              onChange={(value) => {
                setTouched(true);
                setLocationId(value);
              }}
              placeholder="Default location"
              noneLabel="Default location (sales floor)"
              options={(locations.data ?? []).map((location) => ({
                value: location.id,
                label: `${location.code} · ${location.name}`,
              }))}
            />
          </WithQuickCreate>
        </Field>
        <Field id="pr-notes" label="Notes" className="md:col-span-2">
          <Textarea
            id="pr-notes"
            value={notes}
            onChange={(event) => {
              setTouched(true);
              setNotes(event.target.value);
            }}
            maxLength={2000}
            rows={2}
          />
        </Field>
      </FormSection>
      <section className="flex flex-col gap-3" aria-label="Items going back">
        {!againstReceipt ? (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="pr-add" className="text-sm font-medium">
              Items going back
            </label>
            <EntityPicker<CatalogSearchResultDto>
              id="pr-add"
              value={null}
              onChange={add}
              search={searchCatalog}
              onScan={async (code) => (await searchCatalog(code))[0] ?? null}
              getKey={(result) => result.variantId}
              renderOption={(result) => (
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{searchResultName(result)}</span>
                  <span className="font-mono text-xs text-muted-foreground">{result.sku}</span>
                </span>
              )}
              renderValue={(result) => searchResultName(result)}
              placeholder="Search or scan to add an item"
              queryKey={["catalog", "search"]}
              disabled={!supplier}
            />
          </div>
        ) : (
          <h2 className="text-sm font-medium">What goes back from this delivery</h2>
        )}
        {errors.lines ? (
          <p role="alert" className="text-xs font-medium text-destructive-strong">
            {errors.lines}
          </p>
        ) : null}
        {lines.length > 0 ? (
          <ul className="flex flex-col divide-y rounded-md border" aria-label="Return lines">
            {lines.map((line) => {
              const qtyError = errors[`qtyMilli-${line.key}`];
              const costError = errors[`costPaisa-${line.key}`];
              const total =
                line.cost !== null && line.qty !== null ? lineAmount(line.cost, line.qty) : null;
              return (
                <li key={line.key} className="grid gap-3 p-3 md:grid-cols-[minmax(0,1fr)_auto]">
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium">{line.item.name}</span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {line.item.sku}
                      {line.batchLabel ? ` · ${line.batchLabel}` : ""}
                    </span>
                    {line.returnableMilli !== null ? (
                      <span className="text-xs text-muted-foreground">
                        Left to return:{" "}
                        <Qty value={milliQty(line.returnableMilli)} unit={line.item.unitCode} />
                      </span>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-start gap-2 md:justify-end">
                    <div className="w-44">
                      <BatchSelect
                        line={line}
                        onChange={(batchId) => setLine(line.key, { batchId })}
                      />
                    </div>
                    <div className="flex w-32 flex-col gap-0.5">
                      <QtyInput
                        aria-label={`Quantity of ${line.item.sku} going back`}
                        aria-invalid={qtyError ? true : undefined}
                        value={line.qty}
                        onChange={(qty) => {
                          setErrors((all) => ({ ...all, [`qtyMilli-${line.key}`]: "" }));
                          setLine(line.key, { qty });
                        }}
                        onInputError={(message) =>
                          setErrors((all) => ({ ...all, [`qtyMilli-${line.key}`]: message ?? "" }))
                        }
                        unit={line.item.unitCode}
                        allowsFraction={line.item.allowsFraction}
                        placeholder={againstReceipt ? "0" : undefined}
                      />
                      {qtyError ? (
                        <span role="alert" className="text-xs font-medium text-destructive-strong">
                          {qtyError}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex w-36 flex-col gap-0.5">
                      <MoneyInput
                        aria-label={`Credit per ${line.item.unitCode} of ${line.item.sku}`}
                        aria-invalid={costError ? true : undefined}
                        value={line.cost}
                        onChange={(cost) => {
                          setErrors((all) => ({ ...all, [`costPaisa-${line.key}`]: "" }));
                          setLine(line.key, { cost });
                        }}
                        placeholder={line.goodsReceiptItemId ? "Billed cost" : "Last cost"}
                      />
                      {costError ? (
                        <span role="alert" className="text-xs font-medium text-destructive-strong">
                          {costError}
                        </span>
                      ) : total !== null ? (
                        <span className="text-xs text-muted-foreground">
                          Credit <Money value={total} />
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          Credit per {line.item.unitCode}
                        </span>
                      )}
                    </div>
                    {!againstReceipt ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove ${line.item.sku}`}
                        onClick={() => {
                          setTouched(true);
                          setLines((all) => all.filter((entry) => entry.key !== line.key));
                        }}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : againstReceipt ? (
          <p className="text-sm text-muted-foreground">Everything on this receipt has gone back.</p>
        ) : null}
      </section>
    </FormLayout>
  );
}

function useGoodsReceipt(id: string | null) {
  return useQuery({
    queryKey: purchasingKeys.document("receipts", id ?? "none"),
    queryFn: () => api.get<GoodsReceiptDto>(`/goods-receipts/${id ?? ""}`),
    enabled: id !== null,
  });
}

export function PurchaseReturnNew({ receiptId }: { receiptId: string | null }) {
  const receipt = useGoodsReceipt(receiptId);
  const units = useFractionUnits();
  const crumbs = [{ label: "Purchase returns", href: "/purchasing/returns" }, { label: "New" }];
  if ((receiptId !== null && (receipt.isPending || receipt.isError)) || !units.ready)
    return (
      <>
        <PageHeader title="New purchase return" breadcrumbs={crumbs} />
        {receipt.isError ? (
          <ErrorState error={receipt.error} onRetry={() => void receipt.refetch()} />
        ) : (
          <PageSkeleton />
        )}
      </>
    );
  const usable = receipt.data?.status === "posted" ? receipt.data : undefined;
  return (
    <>
      <PageHeader
        title="New purchase return"
        description={
          usable ? `From receipt ${usable.number ?? ""} of ${usable.supplier.name}.` : undefined
        }
        breadcrumbs={crumbs}
      />
      {receiptId !== null && !usable ? (
        <Alert tone="warning" title="This receipt is not posted" className="mb-4">
          Goods can be returned from a receipt only after it is posted.
        </Alert>
      ) : null}
      <PurchaseReturnForm receipt={usable} />
    </>
  );
}

function usePurchaseReturn(id: string) {
  return useQuery({
    queryKey: purchasingKeys.document("returns", id),
    queryFn: () => api.get<PurchaseReturnDto>(`/purchase-returns/${id}`),
  });
}

export function PurchaseReturnEdit({ id }: { id: string }) {
  const entry = usePurchaseReturn(id);
  const receipt = useGoodsReceipt(entry.data?.goodsReceipt?.id ?? null);
  const units = useFractionUnits();
  const crumbs = [{ label: "Purchase returns", href: "/purchasing/returns" }];
  const needsReceipt = Boolean(entry.data?.goodsReceipt);
  if (entry.isPending || entry.isError || !units.ready || (needsReceipt && receipt.isPending))
    return (
      <>
        <PageHeader title="Edit purchase return" breadcrumbs={crumbs} />
        {entry.isError ? (
          <ErrorState error={entry.error} onRetry={() => void entry.refetch()} />
        ) : (
          <PageSkeleton />
        )}
      </>
    );
  return (
    <>
      <PageHeader
        title="Edit draft return"
        breadcrumbs={[
          ...crumbs,
          { label: returnNumber(entry.data), href: `/purchasing/returns/${id}` },
          { label: "Edit" },
        ]}
      />
      {entry.data.status === "draft" ? (
        <PurchaseReturnForm
          key={entry.data.updatedAt}
          current={entry.data}
          receipt={receipt.data}
        />
      ) : (
        <Alert tone="info" title="Only drafts can be edited">
          This return is posted. Record any correction with a new document.
        </Alert>
      )}
    </>
  );
}

type Confirming = "post" | "delete" | null;

/** PUR-07: one purchase return — its lines, credit and posting. */
export function PurchaseReturnPage({ id }: { id: string }) {
  const router = useRouter();
  const { can } = useSession();
  const entry = usePurchaseReturn(id);
  const mutation = usePurchasingMutation();
  const [confirming, setConfirming] = useState<Confirming>(null);
  /** Q-SER1: the serials of serial-tracked units going back, asked when posting. */
  const serials = useSerialPrompt("return-post");
  const [serialsOpen, setSerialsOpen] = useState(false);
  const crumbs = [{ label: "Purchase returns", href: "/purchasing/returns" }];

  if (entry.isPending || entry.isError)
    return (
      <>
        <PageHeader title="Purchase return" breadcrumbs={crumbs} />
        {entry.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={entry.error} onRetry={() => void entry.refetch()} />
        )}
      </>
    );
  const data = entry.data;
  const draft = data.status === "draft";
  const showCost = data.totalPaisa !== undefined;
  const kind = confirming ?? "post";
  const text = {
    post: {
      title: "Post this return?",
      description: `The goods leave stock from ${data.location.code} and ${data.supplier.name}'s balance is credited. A posted return cannot be changed.`,
      label: "Post return",
      destructive: false,
    },
    delete: {
      title: "Delete this draft?",
      description: "The draft return is removed. Nothing was posted, so stock is unchanged.",
      label: "Delete draft",
      destructive: true,
    },
  } as const;

  return (
    <>
      <DocumentPage
        title={
          data.number ? <span className="font-mono">{data.number}</span> : "Draft purchase return"
        }
        breadcrumbs={[...crumbs, { label: returnNumber(data) }]}
        status={
          <>
            <ReturnStatusBadge status={data.status} />
            {data.consignment ? <Badge tone="info">Consignment</Badge> : null}
          </>
        }
        facts={[
          {
            label: "Supplier",
            value: (
              <Link href={`/suppliers/${data.supplier.id}`} className="hover:underline">
                {data.supplier.name}
              </Link>
            ),
          },
          { label: "Reason", value: PURCHASE_RETURN_REASON_LABELS[data.reason] },
          ...(data.goodsReceipt
            ? [
                {
                  label: "Receipt",
                  value: (
                    <Link
                      href={`/purchasing/receipts/${data.goodsReceipt.id}`}
                      className="font-mono hover:underline"
                    >
                      {returnNumber(data.goodsReceipt)}
                    </Link>
                  ),
                },
              ]
            : []),
          { label: "Date", value: formatDate(data.businessDate) },
          { label: "From", value: `${data.branch.code} · ${data.location.code}` },
        ]}
        primaryAction={
          draft && can("purchase_return.post") ? (
            <Button onClick={() => setConfirming("post")}>
              <Send aria-hidden />
              Post return
            </Button>
          ) : undefined
        }
        actions={
          draft && can("purchase_return.create")
            ? [
                {
                  label: "Edit draft",
                  icon: Pencil,
                  onSelect: () => router.push(`/purchasing/returns/${data.id}/edit`),
                },
                {
                  label: "Delete draft",
                  icon: Trash2,
                  destructive: true,
                  onSelect: () => setConfirming("delete"),
                },
              ]
            : !draft && can("claim.manage")
              ? [
                  {
                    label: "Raise a claim",
                    icon: FileWarning,
                    onSelect: () =>
                      router.push(
                        `/purchasing/claims/new?supplier=${data.supplier.id}&refType=purchase_return&refId=${data.id}`,
                      ),
                  },
                ]
              : []
        }
        tabs={[
          {
            value: "lines",
            label: "Lines",
            content: (
              <div className="flex flex-col gap-3">
                {draft && !can("purchase_return.post") ? (
                  <Alert tone="info" title="Waiting to be posted">
                    Someone with the “Post purchase returns” permission posts it; stock and the
                    supplier balance change then.
                  </Alert>
                ) : null}
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <caption className="sr-only">Purchase return lines</caption>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="w-10">#</TableHead>
                        <TableHead>Item</TableHead>
                        <TableHead>Batch</TableHead>
                        <TableHead className="text-right">Quantity</TableHead>
                        {showCost ? <TableHead className="text-right">Credit</TableHead> : null}
                        {showCost ? <TableHead className="text-right">Total</TableHead> : null}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.lines.map((line) => (
                        <TableRow key={line.id}>
                          <TableCell className="tabular-nums text-muted-foreground">
                            {line.lineNo}
                          </TableCell>
                          <TableCell>
                            <div className="flex min-w-40 flex-col">
                              <Link
                                href={`/inventory/stock/${line.variant.id}`}
                                className="font-medium hover:underline"
                              >
                                {itemName(line.variant)}
                              </Link>
                              <span className="font-mono text-xs text-muted-foreground">
                                {line.variant.sku}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell className="text-xs">
                            {line.batch ? (
                              <span className="flex min-w-28 flex-col whitespace-nowrap">
                                <span className="font-mono">{line.batch.batchNo ?? "—"}</span>
                                {line.batch.expiryDate ? (
                                  <span className="text-muted-foreground">
                                    exp {formatDate(line.batch.expiryDate)}
                                  </span>
                                ) : null}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">Oldest expiry first</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <Qty value={milliQty(line.qtyMilli)} unit={line.variant.unitCode} />
                          </TableCell>
                          {showCost ? (
                            <TableCell className="text-right">
                              {line.costPaisa == null ? (
                                "—"
                              ) : (
                                <Money value={paisa(line.costPaisa)} />
                              )}
                            </TableCell>
                          ) : null}
                          {showCost ? (
                            <TableCell className="text-right">
                              {line.lineTotalPaisa == null ? (
                                "—"
                              ) : (
                                <Money value={paisa(line.lineTotalPaisa)} />
                              )}
                            </TableCell>
                          ) : null}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                {showCost && data.totalPaisa != null ? (
                  <p className="flex items-baseline justify-end gap-2 text-sm">
                    <span className="text-muted-foreground">Supplier credit</span>
                    <Money value={paisa(data.totalPaisa)} className="text-base font-semibold" />
                  </p>
                ) : null}
                {data.notes ? (
                  <p className="text-sm text-muted-foreground">Notes: {data.notes}</p>
                ) : null}
                <ol
                  className="flex flex-col gap-1 text-sm text-muted-foreground"
                  aria-label="Progress"
                >
                  <li>
                    Drafted {formatDateTime(data.createdAt)}
                    {data.createdBy ? ` by ${data.createdBy.name}` : ""}
                  </li>
                  {data.postedAt ? (
                    <li>
                      Posted {formatDateTime(data.postedAt)}
                      {data.postedBy ? ` by ${data.postedBy.name}` : ""}
                    </li>
                  ) : null}
                </ol>
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "purchase_return", entityId: data.id }}
      />
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(next) => (next ? undefined : setConfirming(null))}
        title={text[kind].title}
        description={text[kind].description}
        confirmLabel={text[kind].label}
        destructive={text[kind].destructive}
        pending={mutation.isPending}
        onConfirm={() =>
          mutation.mutate(
            kind === "delete"
              ? { method: "delete", path: `/purchase-returns/${data.id}` }
              : {
                  method: "post",
                  path: `/purchase-returns/${data.id}/post`,
                  body: { serials: serials.serialList() },
                },
            {
              onSuccess: (result) => {
                setConfirming(null);
                if (kind === "delete") {
                  toast.success("Draft deleted");
                  router.push("/purchasing/returns");
                } else {
                  toast.success(`Return ${returnNumber(result as PurchaseReturnDto)} posted`);
                }
              },
              onError: (error) => {
                const refusal = serialsRefusal(error);
                const line = refusal
                  ? data.lines.find(
                      (entry) => entry.id === refusal.itemId || entry.lineNo === refusal.lineNo,
                    )
                  : undefined;
                if (refusal && line) {
                  serials.ask({
                    key: line.id,
                    label: `Line ${line.lineNo}: ${itemName(line.variant)}`,
                    required: refusal.required,
                  });
                  setConfirming(null);
                  setSerialsOpen(true);
                  return;
                }
                toast.error(errorMessage(error));
              },
            },
          )
        }
      />
      <Dialog open={serialsOpen} onOpenChange={setSerialsOpen}>
        <DialogContent className="sm:max-w-xl">
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!serials.complete) return;
              setSerialsOpen(false);
              setConfirming("post");
            }}
          >
            <DialogHeader>
              <DialogTitle>Serials going back</DialogTitle>
              <DialogDescription>
                Each serial-tracked unit sent back to the supplier is named, so it leaves stock and
                shows as returned to the supplier.
              </DialogDescription>
            </DialogHeader>
            {serials.fields}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSerialsOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!serials.complete}>
                Continue to post
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
