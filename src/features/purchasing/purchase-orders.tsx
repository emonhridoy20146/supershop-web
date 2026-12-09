"use client";

import {
  milliQty,
  paisa,
  businessDateOf,
  uuidv7,
  type PurchaseOrderDto,
  type PurchaseOrderListItemDto,
  type PurchaseOrderShareDto,
  type PurchaseOrderStatus,
  type PurchaseOrderWarningDto,
  type SupplierListItemDto,
  type SupplierRefDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Archive,
  CheckCircle2,
  ClipboardList,
  Copy,
  FileDown,
  Link2,
  Link2Off,
  PackageCheck,
  Pencil,
  Plus,
  Trash2,
  Wand2,
  XCircle,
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
import { Money, Qty } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge, type Status } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { approvedText, DocumentApprovalPanel } from "@/features/workflow/approvals";
import { stillAwaiting } from "@/features/workflow/model";
import { PurchaseOrderEdiMessages } from "@/features/edi/messages";
import { useSession } from "@/features/auth/session";
import { useAllCategories } from "@/features/catalog/api";
import { useFractionUnits } from "@/features/inventory/api";
import { itemName } from "@/features/inventory/stock-list";
import { errorMessage, isStale } from "@/features/settings/common";
import { OrderAsns, SupplierAnswerAlert } from "@/features/procurement/collaboration";
import { useListScreen } from "@/features/settings/list-screen";
import { ApiError, api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { downloadFile, purchasingKeys, usePurchaseOrder, usePurchasingMutation } from "./api";
import {
  breachText,
  budgetScope,
  mayOverride,
  OTB_BUDGETS,
  otbHoldOf,
  periodLabel,
  type OtbHold,
} from "./otb-model";
import {
  OrderLinesEditor,
  orderLineBody,
  orderLineErrors,
  orderLineOf,
  usePackLookup,
  type OrderLine,
} from "./order-lines";
import { LegalHoldBadge } from "@/features/legal-holds/held-badge";
import { useLegalHoldActions } from "@/features/legal-holds/hold-link";

const STATUS: Readonly<Record<PurchaseOrderStatus, { status: Status; label: string }>> = {
  draft: { status: "draft", label: "Draft" },
  approved: { status: "approved", label: "Approved" },
  partial: { status: "pending", label: "Partly received" },
  received: { status: "completed", label: "Received" },
  closed: { status: "completed", label: "Closed" },
  cancelled: { status: "cancelled", label: "Cancelled" },
};

export function PurchaseOrderStatusBadge({ status }: { status: PurchaseOrderStatus }) {
  return <StatusBadge status={STATUS[status].status} label={STATUS[status].label} />;
}

/** Drafts have no number until they are approved (D-042). */
export const orderNumber = (order: { number: string | null }) => order.number ?? "Draft";

function useColumns(): ColumnDef<PurchaseOrderListItemDto>[] {
  return [
    {
      id: "number",
      header: "Order",
      cell: ({ row }) => (
        <Link
          href={`/purchasing/orders/${row.original.id}`}
          className="font-mono font-medium hover:underline"
        >
          {orderNumber(row.original)}
        </Link>
      ),
      meta: { label: "Order", sortField: "number", csv: (order) => order.number ?? "" },
    },
    {
      id: "supplier",
      header: "Supplier",
      cell: ({ row }) => (
        <span className="flex min-w-36 flex-col">
          <span className="font-medium">{row.original.supplier.name}</span>
          <span className="font-mono text-xs text-muted-foreground">
            {row.original.supplier.code}
          </span>
        </span>
      ),
      meta: { label: "Supplier", csv: (order) => order.supplier.name },
    },
    {
      id: "branch",
      header: "Branch",
      cell: ({ row }) => <span className="font-mono">{row.original.branch.code}</span>,
      meta: { label: "Branch", lowPriority: true, csv: (order) => order.branch.code },
    },
    {
      id: "orderDate",
      header: "Ordered",
      cell: ({ row }) => (
        <span className="whitespace-nowrap tabular-nums">
          {row.original.number ? formatDate(row.original.orderDate) : "—"}
        </span>
      ),
      meta: { label: "Ordered", sortField: "orderDate", csv: (order) => order.orderDate },
    },
    {
      id: "expectedDate",
      header: "Expected",
      cell: ({ row }) =>
        row.original.expectedDate ? (
          <span className="whitespace-nowrap tabular-nums">
            {formatDate(row.original.expectedDate)}
          </span>
        ) : (
          "—"
        ),
      meta: {
        label: "Expected",
        sortField: "expectedDate",
        lowPriority: true,
        csv: (order) => order.expectedDate ?? "",
      },
    },
    {
      id: "lines",
      header: "Lines",
      cell: ({ row }) => row.original.lineCount,
      meta: {
        label: "Lines",
        align: "right",
        lowPriority: true,
        csv: (order) => order.lineCount,
      },
    },
    {
      id: "total",
      header: "Total",
      cell: ({ row }) =>
        row.original.totalPaisa == null ? "—" : <Money value={paisa(row.original.totalPaisa)} />,
      meta: { label: "Total", align: "right", csv: (order) => order.totalPaisa ?? "" },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => <PurchaseOrderStatusBadge status={row.original.status} />,
      meta: { label: "Status", csv: (order) => STATUS[order.status].label },
    },
  ];
}

/** PUR-03: purchase orders of the branches the user may see. */
export function PurchaseOrdersList() {
  const router = useRouter();
  const { can, activeBranch } = useSession();
  const columns = useColumns();
  const screen = useListScreen<PurchaseOrderListItemDto>({
    screen: "purchasing.orders",
    path: "/purchase-orders",
    queryKey: (query) =>
      purchasingKeys.documents("orders", { ...query, branch: activeBranch?.id ?? null }),
    sort: "-createdAt",
    filters: { status: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const addButton = can("po.create") ? (
    <Button asChild>
      <Link href="/purchasing/orders/new">
        <Plus aria-hidden />
        New purchase order
      </Link>
    </Button>
  ) : undefined;

  return (
    <>
      <PageHeader
        title="Purchase orders"
        description="Orders to suppliers: drafted, approved by someone else, then received in goods receipts."
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(order) => order.id}
        onOpen={(order) => router.push(`/purchasing/orders/${order.id}`)}
        caption="Purchase orders"
        exportName="purchase-orders"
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
                  ...(Object.keys(STATUS) as PurchaseOrderStatus[]).map((value) => ({
                    value,
                    label: STATUS[value].label,
                  })),
                ],
                onChange: (status) => update({ status }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(order) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{orderNumber(order)}</span>
              <PurchaseOrderStatusBadge status={order.status} />
            </div>
            <span className="text-sm font-medium">{order.supplier.name}</span>
            <span className="flex flex-wrap justify-between gap-x-2 text-sm text-muted-foreground">
              <span>
                {order.lineCount} line{order.lineCount === 1 ? "" : "s"}
                {order.expectedDate ? ` · expected ${formatDate(order.expectedDate)}` : ""}
              </span>
              {order.totalPaisa == null ? null : (
                <Money value={paisa(order.totalPaisa)} className="text-foreground" />
              )}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={ClipboardList}
            title={screen.filtered ? "No purchase orders match" : "No purchase orders yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Draft an order to a supplier; someone else approves it before it is sent."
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

// Draft form -------------------------------------------------------------------------------------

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

// Document page ----------------------------------------------------------------------------------

function WarningsAlert({
  order,
  canFix,
  onFix,
  fixing,
}: {
  order: PurchaseOrderDto;
  canFix: boolean;
  onFix: () => void;
  fixing: boolean;
}) {
  const units = new Map(order.lines.map((line) => [line.lineNo, line.variant.unitCode]));
  return (
    <Alert
      tone="warning"
      title={`${order.warnings.length} line${order.warnings.length === 1 ? " breaks" : "s break"} the supplier's terms`}
    >
      <ul className="mt-1 flex flex-col gap-1">
        {order.warnings.map((warning) => (
          <li key={`${warning.lineNo}-${warning.kind}`}>
            Line {warning.lineNo}: {warning.message} — suggested{" "}
            <Qty
              value={milliQty(warning.suggestedQtyMilli)}
              unit={units.get(warning.lineNo)}
              className="font-medium"
            />
          </li>
        ))}
      </ul>
      {canFix ? (
        <Button
          size="sm"
          variant="outline"
          onClick={onFix}
          disabled={fixing}
          aria-busy={fixing}
          className="mt-2"
        >
          <Wand2 aria-hidden />
          {fixing ? "Updating…" : "Use suggested quantities"}
        </Button>
      ) : null}
    </Alert>
  );
}

/** The draft's lines with each warned line raised to the quantity the supplier accepts. */
function suggestedLines(order: PurchaseOrderDto) {
  const suggestions = new Map<number, PurchaseOrderWarningDto>();
  for (const warning of order.warnings) {
    const known = suggestions.get(warning.lineNo);
    if (!known || warning.suggestedQtyMilli > known.suggestedQtyMilli)
      suggestions.set(warning.lineNo, warning);
  }
  return order.lines.map((line) => {
    const suggestion = suggestions.get(line.lineNo);
    const qtyMilli = suggestion ? suggestion.suggestedQtyMilli : line.qtyMilli;
    // A total typed from the bill no longer matches a new quantity; keep the unit cost instead.
    const cost =
      suggestion || line.lineTotalPaisa === undefined
        ? { costPaisa: line.costPaisa ?? 0 }
        : { lineTotalPaisa: line.lineTotalPaisa };
    return {
      variantId: line.variant.id,
      qtyMilli,
      packId: line.pack?.id ?? null,
      notes: line.notes,
      ...cost,
    };
  });
}

function ApproveDialog({
  order,
  open,
  onOpenChange,
}: {
  order: PurchaseOrderDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const mutation = usePurchasingMutation();
  const [acknowledged, setAcknowledged] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** PUR-15 (D-194): the budgets the last try broke, and whether the approver goes past them. */
  const [hold, setHold] = useState<OtbHold | null>(null);
  const [overBudget, setOverBudget] = useState(false);
  const warned = order.warnings.length > 0;
  const close = (next: boolean) => {
    if (!next) {
      setAcknowledged(false);
      setError(null);
      setHold(null);
      setOverBudget(false);
    }
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (warned && !acknowledged) {
              setError("Confirm the lines that break the supplier's terms");
              return;
            }
            if (hold && !mayOverride(hold)) return;
            if (hold && !overBudget) {
              setError("Confirm approving past the budget");
              return;
            }
            mutation.mutate(
              {
                method: "post",
                path: `/purchase-orders/${order.id}/approve`,
                body: {
                  acknowledgeWarnings: (warned && acknowledged) || (hold !== null && overBudget),
                },
              },
              {
                onSuccess: (result) => {
                  toast.success(
                    approvedText(
                      `Purchase order ${orderNumber(result as PurchaseOrderDto)}`,
                      stillAwaiting(result, "draft"),
                    ),
                  );
                  close(false);
                },
                onError: (failure) => {
                  const held =
                    failure instanceof ApiError ? otbHoldOf(failure.rule, failure.details) : null;
                  setHold(held);
                  setError(held ? null : errorMessage(failure));
                },
              },
            );
          }}
          className="flex flex-col gap-4"
        >
          <DialogHeader>
            <DialogTitle>Approve this purchase order?</DialogTitle>
            <DialogDescription>
              It gets its number and can be sent to {order.supplier.name}. Its lines cannot be
              changed afterwards.
            </DialogDescription>
          </DialogHeader>
          {order.totalPaisa == null ? null : (
            <p className="flex items-baseline justify-between gap-2 rounded-md border p-3 text-sm">
              <span className="text-muted-foreground">
                {order.lineCount} line{order.lineCount === 1 ? "" : "s"} · total
              </span>
              <Money value={paisa(order.totalPaisa)} className="text-base font-semibold" />
            </p>
          )}
          {warned ? (
            <div className="flex items-start gap-2 rounded-md border border-warning/50 bg-warning-soft p-3">
              <Checkbox
                id="po-acknowledge"
                checked={acknowledged}
                onCheckedChange={(value) => {
                  setError(null);
                  setAcknowledged(value === true);
                }}
              />
              <Label htmlFor="po-acknowledge" className="text-sm leading-snug font-normal">
                {order.warnings.length} line{order.warnings.length === 1 ? " is" : "s are"} below
                the supplier’s minimum order or not in whole packs. I have checked them and want to
                order these quantities.
              </Label>
            </div>
          ) : null}
          {hold ? (
            <OtbHoldPanel
              hold={hold}
              overBudget={overBudget}
              onOverBudget={(value) => {
                setError(null);
                setOverBudget(value);
              }}
            />
          ) : null}
          {error ? (
            <p role="alert" className="text-sm font-medium text-destructive-strong">
              {error}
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
              {mutation.isPending ? "Approving…" : "Approve"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ShareDialog({
  order,
  open,
  onOpenChange,
}: {
  order: PurchaseOrderDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const mutation = usePurchasingMutation();
  const [days, setDays] = useState("14");
  const [link, setLink] = useState<PurchaseOrderShareDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The PDF opens in any browser without an account; the API path is served on this origin.
  const url = link ? `${window.location.origin}${link.pdfPath}` : "";
  const close = (next: boolean) => {
    if (!next) {
      setLink(null);
      setError(null);
      setDays("14");
    }
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share with the supplier</DialogTitle>
          <DialogDescription>
            A link to the order’s PDF that {order.supplier.name} can open without an account.
            {order.shareExpiresAt && !link ? " Making a new link stops the current one." : ""}
          </DialogDescription>
        </DialogHeader>
        {link ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor="po-share-link">Link</Label>
            <div className="flex gap-2">
              <Input
                id="po-share-link"
                readOnly
                value={url}
                onFocus={(event) => event.target.select()}
              />
              <Button
                variant="outline"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(url)
                    .then(() => toast.success("Link copied"))
                    .catch(() => toast.error("Copy failed; select the link and copy it"))
                }
              >
                <Copy aria-hidden />
                Copy
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Works until {formatDateTime(link.expiresAt)}. It is shown only now; make a new link if
              it is lost.
            </p>
            <DialogFooter>
              <Button onClick={() => close(false)}>Done</Button>
            </DialogFooter>
          </div>
        ) : (
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              const validDays = Number(days);
              if (!Number.isInteger(validDays) || validDays < 1 || validDays > 90) {
                setError("Enter 1 to 90 days");
                return;
              }
              mutation.mutate(
                {
                  method: "post",
                  path: `/purchase-orders/${order.id}/share`,
                  body: { validDays },
                },
                {
                  onSuccess: (result) => setLink(result as PurchaseOrderShareDto),
                  onError: (failure) => setError(errorMessage(failure)),
                },
              );
            }}
          >
            <Field id="po-share-days" label="Link works for (days)" error={error ?? undefined}>
              <Input
                id="po-share-days"
                inputMode="numeric"
                value={days}
                onChange={(event) => {
                  setError(null);
                  setDays(event.target.value.replace(/\D/g, "").slice(0, 2));
                }}
                aria-invalid={error ? true : undefined}
                className="w-24"
              />
            </Field>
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
                <Link2 aria-hidden />
                {mutation.isPending ? "Making link…" : "Make link"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

type Confirming = "cancel" | "close" | "delete" | "revoke" | null;

/** PUR-03: one purchase order — lines, received so far, approval and the supplier link. */
export function PurchaseOrderPage({ id }: { id: string }) {
  const holdActions = useLegalHoldActions();
  const router = useRouter();
  const { can, me } = useSession();
  const order = usePurchaseOrder(id);
  const mutation = usePurchasingMutation();
  const [confirming, setConfirming] = useState<Confirming>(null);
  const [approving, setApproving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [openedAt] = useState(() => Date.now());
  const crumbs = [{ label: "Purchase orders", href: "/purchasing/orders" }];

  if (order.isPending || order.isError)
    return (
      <>
        <PageHeader title="Purchase order" breadcrumbs={crumbs} />
        {order.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={order.error} onRetry={() => void order.refetch()} />
        )}
      </>
    );
  const data = order.data;
  const mine = data.createdBy?.id === me.user.id;
  const open = data.status === "approved" || data.status === "partial";
  const showCost = data.totalPaisa !== undefined;
  const shareActive =
    data.shareExpiresAt !== null && new Date(data.shareExpiresAt).getTime() > openedAt;

  const run = (kind: Exclude<Confirming, null>, reason: string) => {
    const request =
      kind === "delete"
        ? { method: "delete" as const, path: `/purchase-orders/${data.id}` }
        : kind === "revoke"
          ? { method: "delete" as const, path: `/purchase-orders/${data.id}/share` }
          : {
              method: "post" as const,
              path: `/purchase-orders/${data.id}/${kind}`,
              body: { reason },
            };
    mutation.mutate(request, {
      onSuccess: () => {
        setConfirming(null);
        toast.success(
          kind === "cancel"
            ? "Purchase order cancelled"
            : kind === "close"
              ? "Purchase order closed"
              : kind === "revoke"
                ? "Supplier link stopped"
                : "Draft deleted",
        );
        if (kind === "delete") router.push("/purchasing/orders");
      },
      onError: (error) => toast.error(errorMessage(error)),
    });
  };

  const fixQuantities = () =>
    mutation.mutate(
      {
        method: "patch",
        path: `/purchase-orders/${data.id}`,
        body: { lines: suggestedLines(data), ifUnmodifiedSince: data.updatedAt },
      },
      {
        onSuccess: () => toast.success("Quantities rounded to the supplier's terms"),
        onError: (error) =>
          toast.error(
            isStale(error)
              ? "Someone else changed this draft; it has been reloaded."
              : errorMessage(error),
          ),
      },
    );

  const download = async () => {
    setDownloading(true);
    await downloadFile(`/purchase-orders/${data.id}/pdf`, `${data.number ?? "purchase-order"}.pdf`);
    setDownloading(false);
  };

  const primary =
    data.status === "draft" && can("po.approve") && !mine ? (
      <Button onClick={() => setApproving(true)}>
        <CheckCircle2 aria-hidden />
        Approve
      </Button>
    ) : open && can("grn.create") ? (
      <Button asChild>
        <Link href={`/purchasing/receipts/new?order=${data.id}`}>
          <PackageCheck aria-hidden />
          Receive goods
        </Link>
      </Button>
    ) : open && can("po.share") ? (
      <Button onClick={() => setSharing(true)}>
        <Link2 aria-hidden />
        Share with supplier
      </Button>
    ) : undefined;

  const actions = [
    ...(data.status === "draft" && can("po.create")
      ? [
          {
            label: "Edit draft",
            icon: Pencil,
            onSelect: () => router.push(`/purchasing/orders/${data.id}/edit`),
          },
        ]
      : []),
    {
      label: downloading ? "Preparing PDF…" : "Download PDF",
      icon: FileDown,
      disabled: downloading,
      onSelect: () => void download(),
    },
    ...(open && can("po.share") && can("grn.create")
      ? [{ label: "Share with supplier", icon: Link2, onSelect: () => setSharing(true) }]
      : []),
    ...(open && can("po.share") && shareActive
      ? [{ label: "Stop supplier link", icon: Link2Off, onSelect: () => setConfirming("revoke") }]
      : []),
    ...(open && can("po.cancel")
      ? [{ label: "Close order", icon: Archive, onSelect: () => setConfirming("close") }]
      : []),
    ...((data.status === "approved" || data.status === "draft") &&
    data.receipts.length === 0 &&
    can("po.cancel")
      ? [
          {
            label: "Cancel order",
            icon: XCircle,
            destructive: true,
            onSelect: () => setConfirming("cancel"),
          },
        ]
      : []),
    ...(data.status === "draft" && can("po.create")
      ? [
          {
            label: "Delete draft",
            icon: Trash2,
            destructive: true,
            onSelect: () => setConfirming("delete"),
          },
        ]
      : []),
  ];

  const text = {
    cancel: {
      title: `Cancel ${orderNumber(data)}?`,
      description:
        "Nothing has been received against it. The order stays on record as cancelled and its supplier link stops.",
      label: "Cancel order",
      reason: true,
    },
    close: {
      title: `Close ${orderNumber(data)}?`,
      description:
        "Use this when the rest will not come. What was received stays; the open quantities are dropped.",
      label: "Close order",
      reason: true,
    },
    delete: {
      title: "Delete this draft?",
      description: "The draft is removed. It was never approved, so it has no number.",
      label: "Delete draft",
      reason: false,
    },
    revoke: {
      title: "Stop the supplier link?",
      description: "The link stops working at once. You can make a new one later.",
      label: "Stop link",
      reason: false,
    },
  } as const;
  const kind = confirming ?? "cancel";

  return (
    <>
      <DocumentPage
        title={
          data.number ? <span className="font-mono">{data.number}</span> : "Draft purchase order"
        }
        breadcrumbs={[...crumbs, { label: orderNumber(data) }]}
        status={
          <span className="flex flex-wrap items-center gap-2">
            <PurchaseOrderStatusBadge status={data.status} />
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
          { label: "Branch", value: data.branch.code },
          ...(data.expectedDate
            ? [{ label: "Expected", value: formatDate(data.expectedDate) }]
            : []),
          ...(data.totalPaisa != null
            ? [{ label: "Total", value: <Money value={paisa(data.totalPaisa)} /> }]
            : []),
        ]}
        primaryAction={primary}
        actions={[
          ...actions,
          ...(data.number
            ? holdActions({
                subjectType: "document",
                documentType: "purchase_order",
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
                <DocumentApprovalPanel docType="purchase_order" refId={data.id} />
                {data.status === "draft" && mine && can("po.approve") ? (
                  <Alert tone="info" title="Waiting for approval">
                    You drafted this order, so someone else must approve it.
                  </Alert>
                ) : data.status === "draft" && !can("po.approve") ? (
                  <Alert tone="info" title="Waiting for approval">
                    A manager with the “Approve purchase orders” permission approves it.
                  </Alert>
                ) : null}
                {data.status === "draft" && data.warnings.length > 0 ? (
                  <WarningsAlert
                    order={data}
                    canFix={can("po.create")}
                    onFix={fixQuantities}
                    fixing={mutation.isPending}
                  />
                ) : null}
                {data.status === "cancelled" ? (
                  <Alert tone="info" title="Cancelled">
                    {data.cancelReason}
                    {data.cancelledBy ? ` · ${data.cancelledBy.name}` : ""}
                  </Alert>
                ) : null}
                {data.status === "closed" ? (
                  <Alert tone="info" title="Closed">
                    {data.closeReason}
                    {data.closedBy ? ` · ${data.closedBy.name}` : ""}
                  </Alert>
                ) : null}
                <SupplierAnswerAlert order={data} />
                {open && shareActive ? (
                  <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <Link2 className="size-4" aria-hidden />
                    Supplier link works until {formatDateTime(data.shareExpiresAt ?? "")}
                  </p>
                ) : null}
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <caption className="sr-only">Purchase order lines</caption>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="w-10">#</TableHead>
                        <TableHead>Item</TableHead>
                        <TableHead className="text-right">Ordered</TableHead>
                        <TableHead className="text-right">Received</TableHead>
                        {showCost ? <TableHead className="text-right">Cost</TableHead> : null}
                        {showCost ? <TableHead className="text-right">Total</TableHead> : null}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.lines.map((line) => {
                        const packs =
                          line.pack && line.qtyMilli % line.pack.factorMilli === 0
                            ? line.qtyMilli / line.pack.factorMilli
                            : null;
                        return (
                          <TableRow key={line.id}>
                            <TableCell className="tabular-nums text-muted-foreground">
                              {line.lineNo}
                            </TableCell>
                            <TableCell>
                              <div className="flex min-w-40 flex-col">
                                <span className="font-medium">{itemName(line.variant)}</span>
                                <span className="font-mono text-xs text-muted-foreground">
                                  {line.variant.sku}
                                </span>
                                {line.notes ? (
                                  <span className="text-xs text-muted-foreground">
                                    {line.notes}
                                  </span>
                                ) : null}
                              </div>
                            </TableCell>
                            <TableCell className="text-right">
                              <Qty value={milliQty(line.qtyMilli)} unit={line.variant.unitCode} />
                              {line.pack && packs !== null ? (
                                <span className="block text-xs text-muted-foreground">
                                  {packs} {line.pack.unitCode}
                                </span>
                              ) : null}
                            </TableCell>
                            <TableCell className="text-right">
                              {line.receivedMilli > 0 ? (
                                <Qty
                                  value={milliQty(line.receivedMilli)}
                                  className={
                                    line.receivedMilli < line.qtyMilli
                                      ? "text-warning-strong"
                                      : undefined
                                  }
                                />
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
                                {line.lineTotalPaisa == null ? (
                                  "—"
                                ) : (
                                  <Money value={paisa(line.lineTotalPaisa)} />
                                )}
                              </TableCell>
                            ) : null}
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
                {showCost && data.totalPaisa != null ? (
                  <p className="flex items-baseline justify-end gap-2 text-sm">
                    <span className="text-muted-foreground">
                      {data.lineCount} line{data.lineCount === 1 ? "" : "s"} · total
                    </span>
                    <Money value={paisa(data.totalPaisa)} className="text-base font-semibold" />
                  </p>
                ) : null}
                {data.notes ? (
                  <p className="text-sm text-muted-foreground">Notes: {data.notes}</p>
                ) : null}
                {data.status === "draft" ? null : <OrderAsns orderId={data.id} />}
                <ol
                  className="flex flex-col gap-1 text-sm text-muted-foreground"
                  aria-label="Progress"
                >
                  <li>
                    Drafted {formatDateTime(data.createdAt)}
                    {data.createdBy ? ` by ${data.createdBy.name}` : ""}
                  </li>
                  {data.approvedAt ? (
                    <li>
                      Approved {formatDateTime(data.approvedAt)}
                      {data.approvedBy ? ` by ${data.approvedBy.name}` : ""}
                    </li>
                  ) : null}
                  {data.closedAt ? (
                    <li>
                      Closed {formatDateTime(data.closedAt)}
                      {data.closedBy ? ` by ${data.closedBy.name}` : ""}
                    </li>
                  ) : null}
                  {data.cancelledAt ? (
                    <li>
                      Cancelled {formatDateTime(data.cancelledAt)}
                      {data.cancelledBy ? ` by ${data.cancelledBy.name}` : ""}
                    </li>
                  ) : null}
                </ol>
              </div>
            ),
          },
          ...(can("supplier.edi.view")
            ? [
                {
                  value: "edi",
                  label: "EDI",
                  content: <PurchaseOrderEdiMessages purchaseOrderId={data.id} />,
                },
              ]
            : []),
          {
            value: "receipts",
            label: `Receipts (${data.receipts.length})`,
            content:
              data.receipts.length === 0 ? (
                <EmptyState
                  icon={ClipboardList}
                  title="Nothing received yet"
                  description={
                    open
                      ? "Goods that arrive for this order are received in a goods receipt."
                      : "Goods are received against an order once it is approved."
                  }
                />
              ) : (
                <ul className="flex flex-col divide-y rounded-lg border">
                  {data.receipts.map((receipt) => (
                    <li key={receipt.id} className="flex items-center justify-between gap-2 p-3">
                      <Link
                        href={`/purchasing/receipts/${receipt.id}`}
                        className="font-mono font-medium hover:underline"
                      >
                        {receipt.number ?? "Draft receipt"}
                      </Link>
                      <span className="flex items-center gap-2 text-sm text-muted-foreground">
                        {formatDate(receipt.businessDate)}
                        <Badge tone={receipt.status === "posted" ? "success" : "neutral"}>
                          {receipt.status === "posted" ? "Posted" : "Draft"}
                        </Badge>
                      </span>
                    </li>
                  ))}
                </ul>
              ),
          },
        ]}
        timeline={{ entityType: "purchase_order", entityId: data.id }}
      />
      <ApproveDialog order={data} open={approving} onOpenChange={setApproving} />
      <ShareDialog order={data} open={sharing} onOpenChange={setSharing} />
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(next) => (next ? undefined : setConfirming(null))}
        title={text[kind].title}
        description={text[kind].description}
        confirmLabel={text[kind].label}
        destructive={kind !== "revoke"}
        requireReason={text[kind].reason}
        pending={mutation.isPending}
        onConfirm={(reason) => run(kind, reason)}
      />
    </>
  );
}

/** PUR-15 (D-194): why approving was held, and the override when this person may give it. */
function OtbHoldPanel({
  hold,
  overBudget,
  onOverBudget,
}: {
  hold: OtbHold;
  overBudget: boolean;
  onOverBudget: (value: boolean) => void;
}) {
  const { me } = useSession();
  const categories = useAllCategories("all");
  const scopeOf = (breach: OtbHold["breaches"][number]) =>
    budgetScope({
      branch: me.branches.find((branch) => branch.id === breach.branchId) ?? null,
      category: categories.data?.find((category) => category.id === breach.categoryId) ?? null,
    });
  return (
    <div className="flex flex-col gap-2 rounded-md border border-destructive/40 bg-destructive-soft p-3 text-sm">
      <p className="font-medium text-destructive-strong">Held by the open-to-buy budget</p>
      <ul className="flex flex-col gap-1">
        {hold.breaches.map((breach) => (
          <li key={breach.budgetId}>
            <span className="font-medium">
              {periodLabel(breach.period)}, {scopeOf(breach)}:
            </span>{" "}
            {breachText(breach)}
          </li>
        ))}
      </ul>
      {mayOverride(hold) ? (
        <div className="flex items-start gap-2">
          <Checkbox
            id="po-over-budget"
            checked={overBudget}
            onCheckedChange={(value) => onOverBudget(value === true)}
          />
          <Label htmlFor="po-over-budget" className="text-sm leading-snug font-normal">
            Approve it past the budget. This is recorded with my name.
          </Label>
        </div>
      ) : (
        <p>
          Only someone allowed to override open-to-buy can approve it, or raise the budget in{" "}
          <Link href={OTB_BUDGETS} className="underline">
            Open to buy
          </Link>
          .
        </p>
      )}
    </div>
  );
}
