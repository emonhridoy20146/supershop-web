"use client";

import {
  businessDateOf,
  paisa,
  uuidv7,
  type GoodsReceiptDto,
  type Paisa,
  type PurchaseOrderDto,
  type PurchaseOrderListItemDto,
  type SupplierListItemDto,
  type SupplierRefDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { EntityPicker, CREATE_SUPPLIER } from "@/components/entity-picker";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { useFractionUnits, useLocations } from "@/features/inventory/api";
import { errorMessage, isStale } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useSupplier } from "@/features/suppliers/api";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { purchasingKeys, usePurchaseOrder, usePurchasingMutation } from "./api";
import { orderNumber } from "./purchase-order-parts";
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
import { receiptNumber, useReceipt } from "./goods-receipt-parts";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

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
            create={CREATE_SUPPLIER}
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
          <WithQuickCreate
            entity="location"
            onCreated={(created) => {
              const value = created.id;
              touch();
              setLocationId(value);
            }}
          >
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
          </WithQuickCreate>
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
