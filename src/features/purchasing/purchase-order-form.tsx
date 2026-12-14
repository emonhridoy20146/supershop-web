"use client";

import {
  businessDateOf,
  uuidv7,
  type PurchaseOrderDto,
  type SupplierListItemDto,
  type SupplierRefDto,
} from "@supershop/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { EntityPicker, CREATE_SUPPLIER } from "@/components/entity-picker";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useFractionUnits } from "@/features/inventory/api";
import { errorMessage, isStale } from "@/features/settings/common";
import { ApiError, api } from "@/lib/api";
import { usePurchaseOrder, usePurchasingMutation } from "./api";
import {
  OrderLinesEditor,
  orderLineBody,
  orderLineErrors,
  orderLineOf,
  usePackLookup,
  type OrderLine,
} from "./order-lines";
import { orderNumber } from "./purchase-order-parts";

const searchSuppliers = async (q: string) =>
  (
    await api.list<SupplierListItemDto>("/suppliers", {
      query: { q, status: "active", pageSize: 20, sort: "name" },
    })
  ).data;

/** Field paths from the server (`lines.2.qtyMilli`) as the editor's error keys. */
function serverLineErrors(error: unknown, lines: readonly OrderLine[]): Record<string, string> {
  if (!(error instanceof ApiError)) return {};
  const errors: Record<string, string> = {};
  for (const issue of error.fieldErrors) {
    const match = /^lines\.(\d+)\.(\w+)/.exec(issue.path);
    const line = match ? lines[Number(match[1])] : undefined;
    if (match && line) {
      const field = match[2];
      const key =
        field === "qtyMilli"
          ? `qty-${line.key}`
          : field === "packId"
            ? `pack-${line.key}`
            : field === "costPaisa" || field === "lineTotalPaisa"
              ? `cost-${line.key}`
              : `qty-${line.key}`;
      errors[key] = issue.message;
    } else if (issue.path === "lines") errors.lines = issue.message;
    else if (issue.path === "supplierId") errors.supplier = issue.message;
    else if (issue.path === "expectedDate") errors.expectedDate = issue.message;
  }
  return errors;
}

export function PurchaseOrderForm({ order }: { order?: PurchaseOrderDto }) {
  const router = useRouter();
  const allowsFraction = useFractionUnits();
  const mutation = usePurchasingMutation();
  const current = order ?? null;
  const [id] = useState(() => current?.id ?? uuidv7());
  const [supplier, setSupplier] = useState<SupplierRefDto | null>(current?.supplier ?? null);
  const [expectedDate, setExpectedDate] = useState(current?.expectedDate ?? "");
  const [notes, setNotes] = useState(current?.notes ?? "");
  const [lines, setLines] = useState<OrderLine[]>(() =>
    (current?.lines ?? []).map((line) => orderLineOf(line, allowsFraction)),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [saved, setSaved] = useState(false);
  const packsOf = usePackLookup(lines);
  const today = businessDateOf(new Date());
  const change =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      setTouched(true);
      set(value);
    };

  const submit = () => {
    const problems: Record<string, string> = { ...orderLineErrors(lines) };
    if (!supplier) problems.supplier = "Choose the supplier";
    if (lines.length === 0) problems.lines = "Add at least one item";
    if (expectedDate && expectedDate < today) problems.expectedDate = "Choose today or later";
    setErrors(problems);
    if (Object.keys(problems).length > 0 || !supplier) return;
    setFormError(null);
    const body = {
      supplierId: supplier.id,
      expectedDate: expectedDate || null,
      notes: notes.trim() || null,
      lines: lines.map((line) => orderLineBody(line, packsOf(line.item.variantId))),
    };
    mutation.mutate(
      current
        ? {
            method: "patch",
            path: `/purchase-orders/${current.id}`,
            body: { ...body, ifUnmodifiedSince: current.updatedAt },
          }
        : { method: "post", path: "/purchase-orders", body: { id, ...body } },
      {
        onSuccess: () => {
          setSaved(true);
          toast.success(current ? "Draft saved" : "Purchase order saved as a draft");
          router.push(`/purchasing/orders/${id}`);
        },
        onError: (error) => {
          const fieldErrors = serverLineErrors(error, lines);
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
        router.push(current ? `/purchasing/orders/${current.id}` : "/purchasing/orders")
      }
      error={<FormError message={formError} />}
      stickyActions
    >
      <FormSection
        title="Supplier"
        description="The order is drafted here and approved by someone else before it goes to the supplier."
      >
        <Field id="po-supplier" label="Supplier" required error={errors.supplier}>
          <EntityPicker<SupplierListItemDto | SupplierRefDto>
            create={CREATE_SUPPLIER}
            id="po-supplier"
            value={supplier}
            onChange={(value) => {
              setErrors((all) => ({ ...all, supplier: "" }));
              change(setSupplier)(
                value ? { id: value.id, code: value.code, name: value.name } : null,
              );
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
            invalid={Boolean(errors.supplier)}
          />
        </Field>
        <Field
          id="po-expected"
          label="Expected delivery"
          hint="Optional"
          error={errors.expectedDate}
        >
          <Input
            id="po-expected"
            type="date"
            min={today}
            value={expectedDate}
            onChange={(event) => {
              setErrors((all) => ({ ...all, expectedDate: "" }));
              change(setExpectedDate)(event.target.value);
            }}
            aria-invalid={errors.expectedDate ? true : undefined}
          />
        </Field>
        <Field id="po-notes" label="Notes for the supplier" className="md:col-span-2">
          <Textarea
            id="po-notes"
            value={notes}
            onChange={(event) => change(setNotes)(event.target.value)}
            maxLength={2000}
            rows={2}
          />
        </Field>
      </FormSection>
      <section className="flex flex-col gap-3" aria-label="Order lines">
        <OrderLinesEditor
          lines={lines}
          onChange={change(setLines)}
          supplierId={supplier?.id ?? null}
          errors={errors}
          onError={(key, message) => setErrors((all) => ({ ...all, [key]: message }))}
        />
        <p className="text-xs text-muted-foreground">
          Costs are what the supplier charges, before VAT. A line total typed from the bill is kept
          to the paisa. The server works out the final totals.
        </p>
      </section>
    </FormLayout>
  );
}

export function PurchaseOrderNew() {
  return (
    <>
      <PageHeader
        title="New purchase order"
        breadcrumbs={[{ label: "Purchase orders", href: "/purchasing/orders" }, { label: "New" }]}
      />
      <PurchaseOrderForm />
    </>
  );
}

export function PurchaseOrderEdit({ id }: { id: string }) {
  const order = usePurchaseOrder(id);
  // Whether each unit takes decimals must be known before the draft's lines are filled in.
  const units = useFractionUnits();
  const crumbs = [{ label: "Purchase orders", href: "/purchasing/orders" }];
  if (order.isPending || order.isError || !units.ready)
    return (
      <>
        <PageHeader title="Edit purchase order" breadcrumbs={crumbs} />
        {!order.isError ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={order.error} onRetry={() => void order.refetch()} />
        )}
      </>
    );
  return (
    <>
      <PageHeader
        title="Edit draft purchase order"
        breadcrumbs={[
          ...crumbs,
          { label: orderNumber(order.data), href: `/purchasing/orders/${id}` },
          { label: "Edit" },
        ]}
      />
      {order.data.status === "draft" ? (
        <PurchaseOrderForm key={order.data.updatedAt} order={order.data} />
      ) : (
        <Alert tone="info" title="Only drafts can be edited">
          This order has been approved. Cancel it and draft a new one, or close it once the goods
          that will come have been received.
        </Alert>
      )}
    </>
  );
}
