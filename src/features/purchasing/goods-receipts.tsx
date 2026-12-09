"use client";

import dynamic from "next/dynamic";
import {
  businessDateOf,
  formatPercentBp,
  milliQty,
  paisa,
  uuidv7,
  type GoodsReceiptDto,
  type GoodsReceiptListItemDto,
  type GoodsReceiptStatus,
  type GoodsReceiptWarningDto,
  type Paisa,
  type PurchaseOrderDto,
  type PurchaseOrderListItemDto,
  type SupplierBinStatus,
  type SupplierListItemDto,
  type SupplierRefDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  FileText,
  PackageCheck,
  Paperclip,
  Pencil,
  Plus,
  Printer,
  Send,
  ShieldCheck,
  FileWarning,
  Trash2,
  Truck,
  Undo2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { ImageUploadButton } from "@/components/image-upload";
import { Money, Qty } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { ReceiptLandedCosts } from "@/features/finance/landed-costs";
import { useFractionUnits, useLocations } from "@/features/inventory/api";
import { itemName } from "@/features/inventory/stock-list";
import { parseSerials, serialCountProblem } from "@/features/serials/model";
import { errorMessage, isStale } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { useSupplier } from "@/features/suppliers/api";
import { ApiError, api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { purchasingKeys, usePurchaseOrder, usePurchasingMutation } from "./api";
import { LabelChecksPanel, useLabelChecks } from "./label-checks";
import { issueText, labelRefusalOf, labelSummary } from "./label-model";
import { orderNumber } from "./purchase-orders";
import {
  ReceiptLinesEditor,
  receiptLineBody,
  receiptLineErrors,
  receiptLineOf,
  receiptLinesFromOrder,
  receiptTotal,
  serverReceiptErrors,
  type ReceiptLine,
} from "./receipt-lines";
import { LegalHoldBadge } from "@/features/legal-holds/held-badge";
import { useLegalHoldActions } from "@/features/legal-holds/hold-link";

/** The bill tab brings the supplier-bill screens; it loads when opened (8.5). */
const ReceiptBillPanel = dynamic(
  async () => (await import("@/features/supplier-bills/staff")).ReceiptBillPanel,
);

export function ReceiptStatusBadge({ status }: { status: GoodsReceiptStatus }) {
  return status === "posted" ? (
    <StatusBadge status="posted" label="Posted" />
  ) : (
    <StatusBadge status="draft" label="Draft" />
  );
}

const receiptNumber = (receipt: { number: string | null }) => receipt.number ?? "Draft";

const BIN_STATUS: Readonly<
  Record<SupplierBinStatus, { tone: "success" | "warning"; label: string }>
> = {
  valid: { tone: "success", label: "BIN on record" },
  missing: { tone: "warning", label: "No BIN" },
  mismatch: { tone: "warning", label: "BIN differs from the supplier's" },
};

const columns: ColumnDef<GoodsReceiptListItemDto>[] = [
  {
    id: "number",
    header: "Receipt",
    cell: ({ row }) => (
      <Link
        href={`/purchasing/receipts/${row.original.id}`}
        className="font-mono font-medium hover:underline"
      >
        {receiptNumber(row.original)}
      </Link>
    ),
    meta: { label: "Receipt", sortField: "number", csv: (receipt) => receipt.number ?? "" },
  },
  {
    id: "supplier",
    header: "Supplier",
    cell: ({ row }) => (
      <span className="flex min-w-36 flex-col">
        <span className="font-medium">{row.original.supplier.name}</span>
        <span className="text-xs text-muted-foreground">
          {row.original.supplierInvoiceNo
            ? `Bill ${row.original.supplierInvoiceNo}`
            : "No bill no."}
        </span>
      </span>
    ),
    meta: { label: "Supplier", csv: (receipt) => receipt.supplier.name },
  },
  {
    id: "order",
    header: "Order",
    cell: ({ row }) =>
      row.original.purchaseOrder ? (
        <Link
          href={`/purchasing/orders/${row.original.purchaseOrder.id}`}
          className="font-mono hover:underline"
        >
          {orderNumber(row.original.purchaseOrder)}
        </Link>
      ) : (
        <span className="text-muted-foreground">Direct</span>
      ),
    meta: {
      label: "Order",
      lowPriority: true,
      csv: (receipt) => receipt.purchaseOrder?.number ?? "",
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
    meta: { label: "Date", sortField: "businessDate", csv: (receipt) => receipt.businessDate },
  },
  {
    id: "lines",
    header: "Lines",
    cell: ({ row }) => row.original.lineCount,
    meta: {
      label: "Lines",
      align: "right",
      lowPriority: true,
      csv: (receipt) => receipt.lineCount,
    },
  },
  {
    id: "total",
    header: "Total",
    cell: ({ row }) =>
      row.original.totalPaisa == null ? "—" : <Money value={paisa(row.original.totalPaisa)} />,
    meta: { label: "Total", align: "right", csv: (receipt) => receipt.totalPaisa ?? "" },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <ReceiptStatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (receipt) => receipt.status },
  },
];

/** PUR-05: goods received from suppliers, against an order or direct. */
export function GoodsReceiptsList() {
  const router = useRouter();
  const { can, activeBranch } = useSession();
  const screen = useListScreen<GoodsReceiptListItemDto>({
    screen: "purchasing.receipts",
    path: "/goods-receipts",
    queryKey: (query) =>
      purchasingKeys.documents("receipts", { ...query, branch: activeBranch?.id ?? null }),
    sort: "-createdAt",
    filters: { status: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const addButton = can("grn.create") ? (
    <Button asChild>
      <Link href="/purchasing/receipts/new">
        <Plus aria-hidden />
        Receive goods
      </Link>
    </Button>
  ) : undefined;

  return (
    <>
      <PageHeader
        title="Goods receipts"
        description="Deliveries checked in with batch, expiry, cost and the supplier's VAT invoice; stock and cost change when a receipt is posted."
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(receipt) => receipt.id}
        onOpen={(receipt) => router.push(`/purchasing/receipts/${receipt.id}`)}
        caption="Goods receipts"
        exportName="goods-receipts"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search number, bill or supplier",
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
        renderCard={(receipt) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{receiptNumber(receipt)}</span>
              <ReceiptStatusBadge status={receipt.status} />
            </div>
            <span className="text-sm font-medium">{receipt.supplier.name}</span>
            <span className="flex flex-wrap justify-between gap-x-2 text-sm text-muted-foreground">
              <span>
                {formatDate(receipt.businessDate)} · {receipt.lineCount} line
                {receipt.lineCount === 1 ? "" : "s"}
                {receipt.purchaseOrder ? ` · ${orderNumber(receipt.purchaseOrder)}` : ""}
              </span>
              {receipt.totalPaisa == null ? null : (
                <Money value={paisa(receipt.totalPaisa)} className="text-foreground" />
              )}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={PackageCheck}
            title={screen.filtered ? "No receipts match" : "No goods received yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Receive a delivery against an approved purchase order, or directly from a supplier."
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

// Form --------------------------------------------------------------------------------------------

const searchSuppliers = async (q: string) =>
  (
    await api.list<SupplierListItemDto>("/suppliers", {
      query: { q, status: "active", pageSize: 20, sort: "name" },
    })
  ).data;

/** Approved and partly received orders of a supplier: the ones goods can arrive against. */
function useOpenOrders(supplierId: string | null) {
  return useQuery({
    queryKey: purchasingKeys.documents("orders", { open: supplierId }),
    queryFn: async () => {
      const [approved, partial] = await Promise.all(
        (["approved", "partial"] as const).map((status) =>
          api.list<PurchaseOrderListItemDto>("/purchase-orders", {
            query: { supplierId, status, pageSize: 100, sort: "-orderDate" },
          }),
        ),
      );
      return [...(approved?.data ?? []), ...(partial?.data ?? [])];
    },
    enabled: supplierId !== null,
  });
}

function GoodsReceiptForm({
  receipt,
  order,
}: {
  receipt?: GoodsReceiptDto;
  /** Start from this approved order's open lines. */
  order?: PurchaseOrderDto;
}) {
  const router = useRouter();
  const { activeBranch } = useSession();
  const allowsFraction = useFractionUnits();
  const locations = useLocations(activeBranch?.id ?? null);
  const mutation = usePurchasingMutation();
  const current = receipt ?? null;
  const [id] = useState(() => current?.id ?? uuidv7());
  const [supplier, setSupplier] = useState<SupplierRefDto | null>(
    current?.supplier ?? order?.supplier ?? null,
  );
  const [orderId, setOrderId] = useState(current?.purchaseOrder?.id ?? order?.id ?? "");
  const linkedOrder = usePurchaseOrder(orderId || null);
  const supplierDetail = useSupplier(supplier?.id ?? "none", supplier !== null);
  const consignment = supplierDetail.data?.isConsignment === true;
  const openOrders = useOpenOrders(supplier?.id ?? null);
  const [invoiceNo, setInvoiceNo] = useState(current?.supplierInvoiceNo ?? "");
  const [invoiceDate, setInvoiceDate] = useState(current?.supplierInvoiceDate ?? "");
  const [businessDate, setBusinessDate] = useState(
    current?.businessDate ?? businessDateOf(new Date()),
  );
  const [locationId, setLocationId] = useState(current?.location.id ?? "");
  const [mushakNo, setMushakNo] = useState(current?.mushakNo ?? "");
  const [mushakDate, setMushakDate] = useState(current?.mushakDate ?? "");
  const [mushakVat, setMushakVat] = useState<Paisa | null>(
    current?.mushakVatPaisa == null ? null : paisa(current.mushakVatPaisa),
  );
  const [mushakBin, setMushakBin] = useState(current?.mushakBin ?? "");
  const [discount, setDiscount] = useState<Paisa | null>(paisa(current?.discountPaisa ?? 0));
  const [charges, setCharges] = useState<Paisa | null>(paisa(current?.chargesPaisa ?? 0));
  const [notes, setNotes] = useState(current?.notes ?? "");
  const [lines, setLines] = useState<ReceiptLine[]>(() => {
    if (current) {
      const open = new Map(
        (order?.lines ?? []).map((line) => [line.id, line.qtyMilli - line.receivedMilli]),
      );
      return current.lines.map((line) =>
        receiptLineOf(
          line,
          allowsFraction,
          line.purchaseOrderItemId ? (open.get(line.purchaseOrderItemId) ?? null) : null,
        ),
      );
    }
    return order ? receiptLinesFromOrder(order, allowsFraction) : [];
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [touched, setTouched] = useState(order !== undefined && !current);
  const [saved, setSaved] = useState(false);
  const today = businessDateOf(new Date());
  const totals = receiptTotal(lines, discount, charges);
  const touch = () => setTouched(true);
  const clearError = (key: string) => setErrors((all) => ({ ...all, [key]: "" }));

  const chooseOrder = (value: string) => {
    touch();
    setOrderId(value);
    if (!value) {
      setLines((all) =>
        all.map((line) => ({ ...line, purchaseOrderItemId: null, openMilli: null })),
      );
      return;
    }
    // Start from the order's open lines; anything already scanned is kept unlinked.
    void api
      .get<PurchaseOrderDto>(`/purchase-orders/${value}`)
      .then((picked) => {
        const fromOrder = receiptLinesFromOrder(picked, allowsFraction);
        setLines((all) => [
          ...fromOrder,
          ...all
            .filter(
              (line) => !fromOrder.some((entry) => entry.item.variantId === line.item.variantId),
            )
            .map((line) => ({ ...line, purchaseOrderItemId: null, openMilli: null })),
        ]);
      })
      .catch((error: unknown) => toast.error(errorMessage(error)));
  };

  const submit = () => {
    const problems: Record<string, string> = { ...receiptLineErrors(lines) };
    if (!supplier) problems.supplierId = "Choose the supplier";
    if (lines.length === 0) problems.lines = "Receive at least one item";
    if (businessDate > today) problems.businessDate = "Not in the future";
    if (totals.total < 0) problems.discountPaisa = "The discount is more than the lines add up to";
    setErrors(problems);
    if (Object.values(problems).some(Boolean) || !supplier) {
      setFormError("Check the highlighted fields");
      return;
    }
    setFormError(null);
    const header = {
      supplierInvoiceNo: invoiceNo.trim() || null,
      supplierInvoiceDate: invoiceDate || null,
      // Consignment goods carry no VAT invoice (SRM-09).
      mushakNo: consignment ? null : mushakNo.trim() || null,
      mushakDate: consignment ? null : mushakDate || null,
      mushakVatPaisa: consignment ? null : mushakVat,
      mushakBin: consignment ? null : mushakBin.trim() || null,
      businessDate,
      locationId: locationId || null,
      discountPaisa: discount ?? 0,
      chargesPaisa: charges ?? 0,
      notes: notes.trim() || null,
      lines: lines.map((line) => receiptLineBody(consignment ? { ...line, vat: paisa(0) } : line)),
    };
    mutation.mutate(
      current
        ? {
            method: "patch",
            path: `/goods-receipts/${current.id}`,
            body: { ...header, ifUnmodifiedSince: current.updatedAt },
          }
        : {
            method: "post",
            path: "/goods-receipts",
            body: { id, supplierId: supplier.id, purchaseOrderId: orderId || null, ...header },
          },
      {
        onSuccess: () => {
          setSaved(true);
          toast.success(
            current ? "Draft saved" : "Receipt saved as a draft; post it to take the stock in",
          );
          router.push(`/purchasing/receipts/${id}`);
        },
        onError: (error) => {
          setErrors((all) => ({ ...all, ...serverReceiptErrors(error, lines) }));
          setFormError(
            isStale(error)
              ? "Someone else changed this draft. Reload the page and try again."
              : errorMessage(error),
          );
        },
      },
    );
  };

  const supplierBin = supplierDetail.data?.bin ?? null;
  const orderOptions = [
    ...(openOrders.data ?? []).map((entry) => ({
      value: entry.id,
      label: `${orderNumber(entry)}${entry.expectedDate ? ` · due ${formatDate(entry.expectedDate)}` : ""}`,
    })),
    // The order a draft was made against, even if it is no longer listed as open.
    ...(orderId &&
    !(openOrders.data ?? []).some((entry) => entry.id === orderId) &&
    linkedOrder.data
      ? [{ value: orderId, label: orderNumber(linkedOrder.data) }]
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
        router.push(current ? `/purchasing/receipts/${current.id}` : "/purchasing/receipts")
      }
      error={<FormError message={formError} />}
      stickyActions
    >
      <FormSection
        title="Delivery"
        description="Who delivered, against which order, and where the goods are put away."
      >
        <Field id="grn-supplier" label="Supplier" required error={errors.supplierId}>
          <EntityPicker<SupplierListItemDto | SupplierRefDto>
            id="grn-supplier"
            value={supplier}
            onChange={(value) => {
              touch();
              clearError("supplierId");
              setSupplier(value ? { id: value.id, code: value.code, name: value.name } : null);
              if (orderId) chooseOrder("");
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
            disabled={current !== null}
          />
        </Field>
        <Field
          id="grn-order"
          label="Purchase order"
          hint={
            current
              ? "Fixed once the draft is saved"
              : supplier
                ? "Choosing one fills in what is still to come"
                : "Choose the supplier first"
          }
          error={errors.purchaseOrderId}
        >
          <SelectControl
            id="grn-order"
            value={orderId}
            onChange={chooseOrder}
            placeholder={openOrders.isFetching ? "Loading orders…" : "Direct (no order)"}
            noneLabel="Direct (no order)"
            options={orderOptions}
            disabled={current !== null || !supplier}
          />
        </Field>
        <Field
          id="grn-invoice"
          label="Supplier bill / challan no."
          error={errors.supplierInvoiceNo}
        >
          <Input
            id="grn-invoice"
            value={invoiceNo}
            onChange={(event) => {
              touch();
              setInvoiceNo(event.target.value);
            }}
            maxLength={60}
          />
        </Field>
        <Field id="grn-invoice-date" label="Bill date" error={errors.supplierInvoiceDate}>
          <Input
            id="grn-invoice-date"
            type="date"
            max={today}
            value={invoiceDate}
            onChange={(event) => {
              touch();
              setInvoiceDate(event.target.value);
            }}
          />
        </Field>
        <Field id="grn-date" label="Received on" required error={errors.businessDate}>
          <Input
            id="grn-date"
            type="date"
            max={today}
            value={businessDate}
            onChange={(event) => {
              touch();
              clearError("businessDate");
              setBusinessDate(event.target.value);
            }}
            aria-invalid={errors.businessDate ? true : undefined}
          />
        </Field>
        <Field id="grn-location" label="Put away in" error={errors.locationId}>
          <SelectControl
            id="grn-location"
            value={locationId}
            onChange={(value) => {
              touch();
              setLocationId(value);
            }}
            placeholder="Default location"
            noneLabel="Default location (sales floor)"
            options={(locations.data ?? []).map((location) => ({
              value: location.id,
              label: `${location.code} · ${location.name}`,
            }))}
          />
        </Field>
      </FormSection>
      <section className="flex flex-col gap-3" aria-label="Items received">
        <ReceiptLinesEditor
          noVat={consignment}
          lines={lines}
          onChange={(next) => {
            touch();
            setLines(next);
          }}
          errors={errors}
          onError={(key, message) => setErrors((all) => ({ ...all, [key]: message }))}
          onlyLinked={Boolean(orderId)}
        />
      </section>
      <FormSection
        title="Bill"
        description="A discount or extra charges on the whole bill (transport, unloading) are spread over the lines by value into their cost."
      >
        <Field id="grn-discount" label="Bill discount" error={errors.discountPaisa}>
          <MoneyInput
            id="grn-discount"
            value={discount}
            onChange={(value) => {
              touch();
              clearError("discountPaisa");
              setDiscount(value);
            }}
            aria-invalid={errors.discountPaisa ? true : undefined}
          />
        </Field>
        <Field id="grn-charges" label="Charges" error={errors.chargesPaisa}>
          <MoneyInput
            id="grn-charges"
            value={charges}
            onChange={(value) => {
              touch();
              setCharges(value);
            }}
          />
        </Field>
        <div className="flex flex-col gap-1 rounded-md border p-3 text-sm md:col-span-2">
          <p className="flex justify-between gap-2">
            <span className="text-muted-foreground">Lines</span>
            <Money value={totals.subtotal} />
          </p>
          <p className="flex justify-between gap-2">
            <span className="text-muted-foreground">Discount</span>
            <Money value={paisa(-(discount ?? 0))} />
          </p>
          <p className="flex justify-between gap-2">
            <span className="text-muted-foreground">Charges</span>
            <Money value={charges ?? paisa(0)} />
          </p>
          <p className="flex justify-between gap-2 border-t pt-1 font-semibold">
            <span>Bill total</span>
            <Money value={totals.total} />
          </p>
        </div>
      </FormSection>
      {consignment ? (
        <Alert tone="info" title="Consignment goods">
          {supplier?.name} supplies on consignment: the goods stay theirs until sold, so this
          receipt is not a bill and carries no VAT. What is sold is settled from Purchases →
          Consignment.
        </Alert>
      ) : (
        <FormSection
          title="VAT invoice (Mushak-6.3)"
          description="Input VAT is reclaimed only with the Mushak number and a valid supplier BIN; without them it stays in the cost."
        >
          <Field id="grn-mushak-no" label="Mushak-6.3 no." error={errors.mushakNo}>
            <Input
              id="grn-mushak-no"
              value={mushakNo}
              onChange={(event) => {
                touch();
                setMushakNo(event.target.value);
              }}
              maxLength={40}
            />
          </Field>
          <Field id="grn-mushak-date" label="Mushak date" error={errors.mushakDate}>
            <Input
              id="grn-mushak-date"
              type="date"
              max={today}
              value={mushakDate}
              onChange={(event) => {
                touch();
                setMushakDate(event.target.value);
              }}
            />
          </Field>
          <Field
            id="grn-mushak-vat"
            label="VAT stated on it"
            hint="Should equal the VAT of the lines"
            error={errors.mushakVatPaisa}
          >
            <MoneyInput
              id="grn-mushak-vat"
              value={mushakVat}
              onChange={(value) => {
                touch();
                setMushakVat(value);
              }}
            />
          </Field>
          <Field
            id="grn-mushak-bin"
            label="Supplier BIN printed on it"
            hint={
              supplier
                ? supplierBin
                  ? `On record: ${supplierBin}. Leave blank to use it.`
                  : "This supplier has no BIN on record."
                : undefined
            }
            error={errors.mushakBin}
          >
            <Input
              id="grn-mushak-bin"
              inputMode="numeric"
              value={mushakBin}
              onChange={(event) => {
                touch();
                clearError("mushakBin");
                setMushakBin(event.target.value);
              }}
              placeholder={supplierBin ?? ""}
              maxLength={17}
              aria-invalid={errors.mushakBin ? true : undefined}
            />
          </Field>
        </FormSection>
      )}
      <FormSection title="Notes">
        <Field id="grn-notes" label="Notes" className="md:col-span-2">
          <Textarea
            id="grn-notes"
            value={notes}
            onChange={(event) => {
              touch();
              setNotes(event.target.value);
            }}
            maxLength={2000}
            rows={2}
          />
        </Field>
      </FormSection>
    </FormLayout>
  );
}

export function GoodsReceiptNew({ orderId }: { orderId: string | null }) {
  const order = usePurchaseOrder(orderId);
  const units = useFractionUnits();
  const crumbs = [{ label: "Goods receipts", href: "/purchasing/receipts" }, { label: "New" }];
  const waiting = orderId !== null && (order.isPending || order.isError);
  if (waiting || !units.ready)
    return (
      <>
        <PageHeader title="Receive goods" breadcrumbs={crumbs} />
        {order.isError && orderId !== null ? (
          <ErrorState error={order.error} onRetry={() => void order.refetch()} />
        ) : (
          <PageSkeleton />
        )}
      </>
    );
  const usable =
    orderId !== null &&
    order.data &&
    (order.data.status === "approved" || order.data.status === "partial")
      ? order.data
      : undefined;
  return (
    <>
      <PageHeader
        title="Receive goods"
        description={
          usable
            ? `Against ${orderNumber(usable)} from ${usable.supplier.name}. Quantities start at what is still open; change them to what arrived.`
            : undefined
        }
        breadcrumbs={crumbs}
      />
      {orderId !== null && !usable ? (
        <Alert tone="warning" title="This order is not open" className="mb-4">
          Only an approved or partly received order can be received against. Receive the goods
          directly instead.
        </Alert>
      ) : null}
      <GoodsReceiptForm order={usable} />
    </>
  );
}

function useReceipt(id: string) {
  return useQuery({
    queryKey: purchasingKeys.document("receipts", id),
    queryFn: () => api.get<GoodsReceiptDto>(`/goods-receipts/${id}`),
  });
}

export function GoodsReceiptEdit({ id }: { id: string }) {
  const receipt = useReceipt(id);
  const order = usePurchaseOrder(receipt.data?.purchaseOrder?.id ?? null);
  const units = useFractionUnits();
  const crumbs = [{ label: "Goods receipts", href: "/purchasing/receipts" }];
  const needsOrder = Boolean(receipt.data?.purchaseOrder);
  if (receipt.isPending || receipt.isError || !units.ready || (needsOrder && order.isPending))
    return (
      <>
        <PageHeader title="Edit goods receipt" breadcrumbs={crumbs} />
        {receipt.isError ? (
          <ErrorState error={receipt.error} onRetry={() => void receipt.refetch()} />
        ) : (
          <PageSkeleton />
        )}
      </>
    );
  return (
    <>
      <PageHeader
        title="Edit draft receipt"
        breadcrumbs={[
          ...crumbs,
          { label: receiptNumber(receipt.data), href: `/purchasing/receipts/${id}` },
          { label: "Edit" },
        ]}
      />
      {receipt.data.status === "draft" ? (
        <GoodsReceiptForm key={receipt.data.updatedAt} receipt={receipt.data} order={order.data} />
      ) : (
        <Alert tone="info" title="Only drafts can be edited">
          This receipt is posted. Send goods back with a purchase return.
        </Alert>
      )}
    </>
  );
}

// Document page -------------------------------------------------------------------------------------

function WarningDetail({ warning }: { warning: GoodsReceiptWarningDto }) {
  const amounts: { label: string; value: number | undefined }[] = [
    { label: "old cost", value: warning.oldCostPaisa },
    { label: "new cost", value: warning.newCostPaisa },
    { label: "order cost", value: warning.orderCostPaisa },
    { label: "bill cost", value: warning.billCostPaisa },
    { label: "price", value: warning.pricePaisa },
    { label: "MRP", value: warning.mrpPaisa },
    { label: "Mushak VAT", value: warning.mushakVatPaisa },
    { label: "lines' VAT", value: warning.linesVatPaisa },
  ];
  const shown = amounts.filter((entry) => entry.value !== undefined);
  return (
    <li>
      {warning.lineNo > 0 ? `Line ${warning.lineNo}: ` : ""}
      {warning.message}
      {shown.length > 0 ? (
        <span className="text-muted-foreground">
          {" "}
          (
          {shown.map((entry, index) => (
            <span key={entry.label}>
              {index > 0 ? ", " : ""}
              {entry.label} <Money value={paisa(entry.value ?? 0)} />
            </span>
          ))}
          {warning.changeBp !== undefined ? `, ${formatPercentBp(warning.changeBp)}` : ""})
        </span>
      ) : null}
    </li>
  );
}

function PostDialog({
  receipt,
  open,
  onOpenChange,
}: {
  receipt: GoodsReceiptDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const mutation = usePurchasingMutation();
  const [acknowledged, setAcknowledged] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [extra, setExtra] = useState<readonly GoodsReceiptWarningDto[] | null>(null);
  /** CAT-15: serial-tracked lines the server asked serials for, one per piece. */
  const [asked, setAsked] = useState<readonly { itemId: string; required: number }[]>([]);
  const [serialTexts, setSerialTexts] = useState<Record<string, string>>({});
  /** PUR-12: lines the server refused to post for their labels. */
  const [labelRefusal, setLabelRefusal] = useState<ReturnType<typeof labelRefusalOf>>(null);
  /** 7.X1: the supplier has no drug licence in force for the medicines on this receipt. */
  const [licenceRefused, setLicenceRefused] = useState(false);
  const warnings = extra ?? receipt.warnings;
  const serialProblems = Object.fromEntries(
    asked.flatMap((entry) => {
      const problem = serialCountProblem(
        parseSerials(serialTexts[entry.itemId] ?? ""),
        entry.required,
      );
      return problem ? [[entry.itemId, problem]] : [];
    }),
  );
  const close = (next: boolean) => {
    if (!next) {
      setAcknowledged(false);
      setError(null);
      setExtra(null);
      setAsked([]);
      setSerialTexts({});
      setLabelRefusal(null);
    }
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-xl">
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (warnings.length > 0 && !acknowledged) {
              setError("Confirm the warnings to post");
              return;
            }
            if (Object.keys(serialProblems).length > 0) {
              setError("Scan the serial of every piece first");
              return;
            }
            mutation.mutate(
              {
                method: "post",
                path: `/goods-receipts/${receipt.id}/post`,
                body: {
                  acknowledgeWarnings: warnings.length > 0 && acknowledged,
                  serials: asked.map((entry) => ({
                    itemId: entry.itemId,
                    serialNos: parseSerials(serialTexts[entry.itemId] ?? ""),
                  })),
                },
              },
              {
                onSuccess: (result) => {
                  toast.success(`Receipt ${receiptNumber(result as GoodsReceiptDto)} posted`);
                  close(false);
                },
                onError: (failure) => {
                  // Costs may have moved since the draft was read: show the server's list.
                  if (
                    failure instanceof ApiError &&
                    failure.rule === "COST_WARNINGS_UNACKNOWLEDGED" &&
                    typeof failure.details === "object" &&
                    failure.details !== null &&
                    "warnings" in failure.details &&
                    Array.isArray(failure.details.warnings)
                  ) {
                    setExtra(failure.details.warnings as GoodsReceiptWarningDto[]);
                    setAcknowledged(false);
                  }
                  // A serial-tracked line: ask for its serials and keep those already typed.
                  const details = failure instanceof ApiError ? failure.details : null;
                  if (
                    failure instanceof ApiError &&
                    failure.rule === "SERIALS_REQUIRED" &&
                    typeof details === "object" &&
                    details !== null &&
                    "itemId" in details &&
                    typeof details.itemId === "string" &&
                    "required" in details &&
                    typeof details.required === "number"
                  ) {
                    const itemId = details.itemId;
                    const required = details.required;
                    setAsked((current) =>
                      current.some((entry) => entry.itemId === itemId)
                        ? current
                        : [...current, { itemId, required }],
                    );
                    setError(null);
                    return;
                  }
                  if (failure instanceof ApiError && failure.rule === "LABEL_CHECK") {
                    setLabelRefusal(labelRefusalOf(failure.details));
                  }
                  setLicenceRefused(
                    failure instanceof ApiError && failure.rule === "SUPPLIER_DRUG_LICENCE",
                  );
                  setError(errorMessage(failure));
                },
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>Post this receipt?</DialogTitle>
            <DialogDescription>
              The goods enter stock in {receipt.location.code} at their landed cost, the average
              cost is updated and {receipt.supplier.name} is owed the bill. A posted receipt is
              corrected only with a purchase return.
            </DialogDescription>
          </DialogHeader>
          {receipt.totalPaisa == null ? null : (
            <p className="flex items-baseline justify-between gap-2 rounded-md border p-3 text-sm">
              <span className="text-muted-foreground">
                {receipt.lineCount} line{receipt.lineCount === 1 ? "" : "s"} · bill total
              </span>
              <Money value={paisa(receipt.totalPaisa)} className="text-base font-semibold" />
            </p>
          )}
          {warnings.length > 0 ? (
            <div className="flex flex-col gap-2 rounded-md border border-warning/50 bg-warning-soft p-3 text-sm">
              <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto">
                {warnings.map((warning, index) => (
                  <WarningDetail
                    key={`${warning.kind}-${warning.lineNo}-${index}`}
                    warning={warning}
                  />
                ))}
              </ul>
              <div className="flex items-start gap-2">
                <Checkbox
                  id="grn-acknowledge"
                  checked={acknowledged}
                  onCheckedChange={(value) => {
                    setError(null);
                    setAcknowledged(value === true);
                  }}
                />
                <Label htmlFor="grn-acknowledge" className="text-sm leading-snug font-normal">
                  I have checked these and want to post the receipt as it is.
                </Label>
              </div>
            </div>
          ) : null}
          {asked.map((entry) => {
            const line = receipt.lines.find((item) => item.id === entry.itemId);
            const serials = parseSerials(serialTexts[entry.itemId] ?? "");
            const problem = serialProblems[entry.itemId];
            const id = `grn-serials-${entry.itemId}`;
            return (
              <Field
                key={entry.itemId}
                id={id}
                label={`Line ${line?.lineNo ?? ""}: ${line ? itemName(line.variant) : "serials"}`}
                hint={`Sold by serial: scan the serial or IMEI of each of the ${entry.required} pieces, one after another (${serials.length} of ${entry.required}).`}
                error={problem && serials.length > 0 ? problem : undefined}
                required
              >
                <Textarea
                  id={id}
                  rows={Math.min(8, Math.max(3, entry.required))}
                  className="font-mono uppercase"
                  value={serialTexts[entry.itemId] ?? ""}
                  onChange={(event) =>
                    setSerialTexts((current) => ({
                      ...current,
                      [entry.itemId]: event.target.value,
                    }))
                  }
                />
              </Field>
            );
          })}
          {error ? (
            <p role="alert" className="text-sm font-medium text-destructive-strong">
              {error}
            </p>
          ) : null}
          {labelRefusal && labelRefusal.nonCompliantLines.length > 0 ? (
            <ul
              className="flex max-h-48 flex-col gap-2 overflow-y-auto rounded-md border border-destructive/40 p-3 text-sm"
              aria-label="Label problems"
            >
              {labelRefusal.nonCompliantLines.map((entry) => (
                <li key={entry.lineNo}>
                  <span className="font-medium">Line {entry.lineNo}</span>
                  <span className="block text-muted-foreground">
                    {entry.issues.map(issueText).join("; ")}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {licenceRefused ? (
            <p className="text-sm text-muted-foreground">
              Record the supplier&apos;s drug licence and its expiry on{" "}
              <Link
                href={`/suppliers/${receipt.supplier.id}?tab=details`}
                className="underline underline-offset-2"
              >
                {receipt.supplier.name}
              </Link>
              , then post again.
            </p>
          ) : null}
          {labelRefusal ? (
            <p className="text-sm text-muted-foreground">
              Open the Labels tab to check or fix them; a line that cannot pass is removed from the
              draft and returned to the supplier.
            </p>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => close(false)}
              disabled={mutation.isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
              {mutation.isPending ? "Posting…" : "Post receipt"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Attachments({ receipt }: { receipt: GoodsReceiptDto }) {
  const { can } = useSession();
  const mutation = usePurchasingMutation();
  const [removing, setRemoving] = useState<string | null>(null);
  const editable = can("grn.create");
  const sizeText = (size: number) =>
    size >= 1_048_576
      ? `${(size / 1_048_576).toFixed(1)} MB`
      : `${Math.max(1, Math.round(size / 1024))} KB`;

  return (
    <div className="flex flex-col gap-3">
      {editable ? (
        <div className="flex flex-wrap items-center gap-2">
          <ImageUploadButton
            purpose="document_attachment"
            disabled={mutation.isPending}
            onUploaded={(file) =>
              mutation
                .mutateAsync(
                  {
                    method: "post",
                    path: `/goods-receipts/${receipt.id}/attachments`,
                    body: { fileId: file.id },
                  },
                  {
                    onSuccess: () => toast.success("Attached"),
                    onError: (error) => toast.error(errorMessage(error)),
                  },
                )
                .then(
                  () => undefined,
                  () => undefined,
                )
            }
          >
            <Paperclip aria-hidden />
            Attach challan or bill
          </ImageUploadButton>
          <span className="text-xs text-muted-foreground">
            Photo or PDF of the supplier’s papers.
            {receipt.status === "posted" ? " Papers stay with a posted receipt." : ""}
          </span>
        </div>
      ) : null}
      {receipt.attachments.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No papers attached"
          description="Attach the supplier's challan or bill so the receipt can be checked later."
        />
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border">
          {receipt.attachments.map((file) => (
            <li key={file.id} className="flex items-center justify-between gap-2 p-3">
              <a
                href={file.url}
                target="_blank"
                rel="noreferrer"
                className="flex min-w-0 items-center gap-2 font-medium hover:underline"
              >
                <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="truncate">{file.name ?? "Attachment"}</span>
              </a>
              <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                {sizeText(file.size)}
                {editable && receipt.status === "draft" ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${file.name ?? "attachment"}`}
                    onClick={() => setRemoving(file.id)}
                  >
                    <X aria-hidden />
                  </Button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(next) => (next ? undefined : setRemoving(null))}
        title="Remove this attachment?"
        description="The file is taken off the draft receipt."
        confirmLabel="Remove"
        destructive
        pending={mutation.isPending}
        onConfirm={() =>
          mutation.mutate(
            {
              method: "delete",
              path: `/goods-receipts/${receipt.id}/attachments/${removing ?? ""}`,
            },
            {
              onSuccess: () => {
                setRemoving(null);
                toast.success("Attachment removed");
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          )
        }
      />
    </div>
  );
}

function MushakCard({ receipt }: { receipt: GoodsReceiptDto }) {
  const bin = BIN_STATUS[receipt.supplierBinStatus];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">VAT invoice (Mushak-6.3)</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Number</dt>
          <dd>{receipt.mushakNo ?? "—"}</dd>
          <dt className="text-muted-foreground">Date</dt>
          <dd>{receipt.mushakDate ? formatDate(receipt.mushakDate) : "—"}</dd>
          {receipt.mushakVatPaisa !== undefined ? (
            <>
              <dt className="text-muted-foreground">VAT stated</dt>
              <dd>
                {receipt.mushakVatPaisa === null ? (
                  "—"
                ) : (
                  <Money value={paisa(receipt.mushakVatPaisa)} />
                )}
              </dd>
            </>
          ) : null}
          <dt className="text-muted-foreground">Supplier BIN</dt>
          <dd className="flex flex-wrap items-center gap-2">
            <span className="font-mono">{receipt.supplierBin ?? "—"}</span>
            <Badge tone={bin.tone}>{bin.label}</Badge>
          </dd>
          <dt className="text-muted-foreground">Input VAT</dt>
          <dd>
            {receipt.vatClaimable ? (
              <Badge tone="success">Reclaimable</Badge>
            ) : (
              <span className="flex flex-col items-start gap-1">
                <Badge tone="neutral">Kept in cost</Badge>
                <span className="text-xs text-muted-foreground">
                  {receipt.mushakNo === null
                    ? "No Mushak-6.3 number on this bill."
                    : receipt.supplierBinStatus !== "valid"
                      ? "The supplier BIN is missing or does not match."
                      : "Input VAT recovery is switched off in the purchasing settings."}
                </span>
              </span>
            )}
          </dd>
        </dl>
      </CardContent>
    </Card>
  );
}

type Confirming = "delete" | null;

/** PUR-05/06/08/09/11: one goods receipt — lines, bill, VAT invoice, papers and posting. */
export function GoodsReceiptPage({ id }: { id: string }) {
  const holdActions = useLegalHoldActions();
  const router = useRouter();
  const { can } = useSession();
  const receipt = useReceipt(id);
  const labels = useLabelChecks(id);
  const mutation = usePurchasingMutation();
  const [confirming, setConfirming] = useState<Confirming>(null);
  const [posting, setPosting] = useState(false);
  const crumbs = [{ label: "Goods receipts", href: "/purchasing/receipts" }];

  if (receipt.isPending || receipt.isError)
    return (
      <>
        <PageHeader title="Goods receipt" breadcrumbs={crumbs} />
        {receipt.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={receipt.error} onRetry={() => void receipt.refetch()} />
        )}
      </>
    );
  const data = receipt.data;
  const draft = data.status === "draft";
  const showCost = data.totalPaisa !== undefined;

  const primary =
    draft && can("grn.post") ? (
      <Button onClick={() => setPosting(true)}>
        <Send aria-hidden />
        Post receipt
      </Button>
    ) : !draft && can("purchase_return.create") ? (
      <Button variant="outline" asChild>
        <Link href={`/purchasing/returns/new?receipt=${data.id}`}>
          <Undo2 aria-hidden />
          Return goods
        </Link>
      </Button>
    ) : undefined;

  const actions = [
    ...(!draft && can("warehouse.view")
      ? [
          {
            label: "Quality check",
            icon: ShieldCheck,
            onSelect: () => router.push(`/warehouse/quality/receipts/${data.id}`),
          },
        ]
      : []),
    ...(!draft && can("landed_cost.manage")
      ? [
          {
            label: "Add landed cost",
            icon: Truck,
            onSelect: () => router.push(`/purchasing/landed-costs/new?receipt=${data.id}`),
          },
        ]
      : []),
    ...(!draft && can("claim.manage")
      ? [
          {
            label: "Raise a claim",
            icon: FileWarning,
            onSelect: () =>
              router.push(
                `/purchasing/claims/new?supplier=${data.supplier.id}&refType=goods_receipt&refId=${data.id}`,
              ),
          },
        ]
      : []),
    ...(can("label.print")
      ? [
          {
            label: "Print labels",
            icon: Printer,
            onSelect: () => router.push(`/products/labels?receipt=${data.id}`),
          },
        ]
      : []),
    ...(draft && can("grn.create")
      ? [
          {
            label: "Edit draft",
            icon: Pencil,
            onSelect: () => router.push(`/purchasing/receipts/${data.id}/edit`),
          },
          {
            label: "Delete draft",
            icon: Trash2,
            destructive: true,
            onSelect: () => setConfirming("delete"),
          },
        ]
      : []),
  ];

  return (
    <>
      <DocumentPage
        title={
          data.number ? <span className="font-mono">{data.number}</span> : "Draft goods receipt"
        }
        breadcrumbs={[...crumbs, { label: receiptNumber(data) }]}
        status={
          <span className="flex flex-wrap items-center gap-2">
            <ReceiptStatusBadge status={data.status} />
            {data.consignment ? <Badge tone="info">Consignment · not a bill</Badge> : null}
            <LegalHoldBadge subjectType="document" subjectId={data.id} />
          </span>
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
          ...(data.purchaseOrder
            ? [
                {
                  label: "Order",
                  value: (
                    <Link
                      href={`/purchasing/orders/${data.purchaseOrder.id}`}
                      className="font-mono hover:underline"
                    >
                      {orderNumber(data.purchaseOrder)}
                    </Link>
                  ),
                },
              ]
            : []),
          ...(data.supplierInvoiceNo
            ? [
                {
                  label: "Bill",
                  value: `${data.supplierInvoiceNo}${data.supplierInvoiceDate ? ` · ${formatDate(data.supplierInvoiceDate)}` : ""}`,
                },
              ]
            : []),
          { label: "Received", value: formatDate(data.businessDate) },
          { label: "Into", value: `${data.branch.code} · ${data.location.code}` },
        ]}
        primaryAction={primary}
        actions={[
          ...actions,
          ...(data.number
            ? holdActions({
                subjectType: "document",
                documentType: "goods_receipt",
                subject: { id: data.id, label: data.number },
              })
            : []),
        ]}
        tabs={[
          {
            value: "lines",
            label: "Lines",
            content: (
              <div className="flex flex-col gap-3">
                {draft && data.warnings.length > 0 ? (
                  <Alert
                    tone="warning"
                    title={`${data.warnings.length} thing${data.warnings.length === 1 ? "" : "s"} to check before posting`}
                  >
                    <ul className="mt-1 flex flex-col gap-1">
                      {data.warnings.map((warning, index) => (
                        <WarningDetail
                          key={`${warning.kind}-${warning.lineNo}-${index}`}
                          warning={warning}
                        />
                      ))}
                    </ul>
                  </Alert>
                ) : null}
                {draft && !can("grn.post") ? (
                  <Alert tone="info" title="Waiting to be posted">
                    Someone with the “Post goods receipts” permission posts it; stock changes then.
                  </Alert>
                ) : null}
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <caption className="sr-only">Goods receipt lines</caption>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="w-10">#</TableHead>
                        <TableHead>Item</TableHead>
                        <TableHead>Batch</TableHead>
                        <TableHead className="text-right">Received</TableHead>
                        <TableHead className="text-right">Free</TableHead>
                        {showCost ? <TableHead className="text-right">Cost</TableHead> : null}
                        {showCost ? <TableHead className="text-right">VAT</TableHead> : null}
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
                                {data.purchaseOrder && line.purchaseOrderItemId === null
                                  ? " · not on the order"
                                  : ""}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex min-w-24 flex-col text-xs">
                              <span className="font-mono">{line.batchNo ?? "—"}</span>
                              {line.expiryDate ? (
                                <span className="text-muted-foreground">
                                  exp {formatDate(line.expiryDate)}
                                </span>
                              ) : line.variant.trackExpiry ? (
                                <span className="text-warning-strong">expiry missing</span>
                              ) : null}
                              {line.mrpPaisa !== null ? (
                                <span className="text-muted-foreground">
                                  MRP <Money value={paisa(line.mrpPaisa)} />
                                </span>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            <Qty value={milliQty(line.qtyMilli)} unit={line.variant.unitCode} />
                            {line.returnedMilli > 0 ? (
                              <span className="block text-xs text-muted-foreground">
                                returned <Qty value={milliQty(line.returnedMilli)} />
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell className="text-right">
                            {line.freeQtyMilli > 0 ? (
                              <Qty value={milliQty(line.freeQtyMilli)} />
                            ) : (
                              "—"
                            )}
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
                              {line.vatPaisa ? <Money value={paisa(line.vatPaisa)} /> : "—"}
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
                {showCost ? (
                  <dl className="ml-auto grid w-full max-w-xs grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
                    <dt className="text-muted-foreground">Lines</dt>
                    <dd className="text-right">
                      <Money value={paisa(data.subtotalPaisa ?? 0)} />
                    </dd>
                    <dt className="text-muted-foreground">Discount</dt>
                    <dd className="text-right">
                      <Money value={paisa(-(data.discountPaisa ?? 0))} />
                    </dd>
                    <dt className="text-muted-foreground">Charges</dt>
                    <dd className="text-right">
                      <Money value={paisa(data.chargesPaisa ?? 0)} />
                    </dd>
                    <dt className="text-muted-foreground">of which VAT</dt>
                    <dd className="text-right">
                      <Money value={paisa(data.vatPaisa ?? 0)} />
                    </dd>
                    <dt className="border-t pt-1 font-semibold">Bill total</dt>
                    <dd className="border-t pt-1 text-right font-semibold">
                      <Money value={paisa(data.totalPaisa ?? 0)} />
                    </dd>
                  </dl>
                ) : null}
                <MushakCard receipt={data} />
                {draft ? null : <ReceiptLandedCosts receiptId={data.id} />}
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
          {
            value: "labels",
            label: labels.data
              ? `Labels (${labelSummary(data.lines, labels.data).checked}/${data.lines.length})`
              : "Labels",
            content: <LabelChecksPanel receipt={data} />,
          },
          ...(draft
            ? []
            : [
                {
                  value: "bill",
                  label: "Invoice and outcome",
                  content: <ReceiptBillPanel receipt={data} />,
                },
              ]),
          {
            value: "papers",
            label: `Papers (${data.attachments.length})`,
            content: <Attachments receipt={data} />,
          },
        ]}
        timeline={{ entityType: "goods_receipt", entityId: data.id }}
      />
      <PostDialog receipt={data} open={posting} onOpenChange={setPosting} />
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(next) => (next ? undefined : setConfirming(null))}
        title="Delete this draft?"
        description="The draft receipt and its lines are removed. Nothing was posted, so stock is unchanged."
        confirmLabel="Delete draft"
        destructive
        pending={mutation.isPending}
        onConfirm={() =>
          mutation.mutate(
            { method: "delete", path: `/goods-receipts/${data.id}` },
            {
              onSuccess: () => {
                setConfirming(null);
                toast.success("Draft deleted");
                router.push("/purchasing/receipts");
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          )
        }
      />
    </>
  );
}
