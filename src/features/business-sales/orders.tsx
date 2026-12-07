"use client";

import {
  formatQty,
  formatTakaPlain,
  milliQty,
  paisa,
  SALES_ORDER_STATUS_LABELS,
  SALES_ORDER_STATUSES,
  uuidv7,
  type BusinessCustomerDto,
  type SalesOrderAction,
  type SalesOrderDto,
  type SalesOrderLineDto,
  type SalesOrderStatus,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { ClipboardList, Pencil, Plus, Truck } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { addressLine } from "@/features/store/address";
import { formatDate, formatDateTime } from "@/lib/format";
import { b2bKeys, useB2bMutation, useBusinessCustomer, useSalesOrder } from "./api";
import {
  defaultAddressId,
  docLineProblems,
  docLinesBody,
  docLinesFrom,
  orderIsOpen,
  orderMoves,
  type DocLine,
} from "./doc-model";
import {
  AddressSelect,
  ChallanStatusBadge,
  CompanyPicker,
  DocLinesEditor,
  DocLinesTable,
} from "./doc-ui";
import { B2B_ROOT } from "./nav";

export const ORDERS = `${B2B_ROOT}/orders`;
const QUOTES = `${B2B_ROOT}/quotes`;
const CHALLANS = `${B2B_ROOT}/challans`;

type Tone = "neutral" | "info" | "warning" | "success" | "destructive";

const ORDER_TONES: Readonly<Record<SalesOrderStatus, Tone>> = {
  draft: "neutral",
  confirmed: "info",
  partially_delivered: "warning",
  delivered: "success",
  closed: "neutral",
  cancelled: "destructive",
};

const SOURCE_LABELS: Readonly<Record<SalesOrderDto["source"], string>> = {
  staff: "Back office",
  portal: "Business portal",
  field: "Field sales",
  quote: "From a quote",
};

export function OrderStatusBadge({ status }: { status: SalesOrderStatus }) {
  return <Badge tone={ORDER_TONES[status]}>{SALES_ORDER_STATUS_LABELS[status]}</Badge>;
}

const columns: ColumnDef<SalesOrderDto>[] = [
  {
    id: "number",
    header: "Order",
    cell: ({ row }) => <span className="font-mono whitespace-nowrap">{row.original.number}</span>,
    meta: { label: "Order", csv: (order) => order.number },
  },
  {
    id: "customer",
    header: "Company",
    cell: ({ row }) => row.original.customer.name,
    meta: { label: "Company", csv: (order) => order.customer.name },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <OrderStatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (order) => SALES_ORDER_STATUS_LABELS[order.status] },
  },
  {
    id: "requestedDate",
    header: "Wanted on",
    cell: ({ row }) =>
      row.original.requestedDate ? formatDate(row.original.requestedDate) : "Any day",
    meta: {
      label: "Wanted on",
      sortField: "requestedDate",
      lowPriority: true,
      csv: (order) => order.requestedDate ?? "",
    },
  },
  {
    id: "customerRef",
    header: "Their order no.",
    cell: ({ row }) => row.original.customerRef ?? "—",
    meta: { label: "Their order no.", lowPriority: true, csv: (order) => order.customerRef ?? "" },
  },
  {
    id: "delivered",
    header: "Delivered",
    cell: ({ row }) => <Money value={paisa(row.original.deliveredPaisa)} />,
    meta: {
      label: "Delivered",
      align: "right",
      lowPriority: true,
      csv: (order) => formatTakaPlain(paisa(order.deliveredPaisa)),
    },
  },
  {
    id: "total",
    header: "Total",
    cell: ({ row }) => <Money value={paisa(row.original.totalPaisa)} />,
    meta: {
      label: "Total",
      align: "right",
      sortField: "totalPaisa",
      csv: (order) => formatTakaPlain(paisa(order.totalPaisa)),
    },
  },
  {
    id: "createdAt",
    header: "Made",
    cell: ({ row }) => formatDateTime(row.original.createdAt),
    meta: { label: "Made", sortField: "createdAt", lowPriority: true, csv: (o) => o.createdAt },
  },
];

/** B2B-04: companies' sales orders, from the back office, the portal, field reps and quotes. */
export function OrdersList() {
  const router = useRouter();
  const { can } = useSession();
  const screen = useListScreen<SalesOrderDto>({
    screen: "b2b.orders",
    path: "/b2b/sales-orders",
    queryKey: (query) => [...b2bKeys.orders, "list", query],
    sort: "-createdAt",
    filters: { status: "", open: "" },
  });
  const { state, update } = screen;
  const add = can("sales_order.manage") ? (
    <Button asChild>
      <Link href={`${ORDERS}/new`}>
        <Plus aria-hidden />
        New order
      </Link>
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Sales orders"
        description="What companies have ordered. A confirmed order waits for its challans; each challan raises its tax invoice on the company's credit."
        primaryAction={add}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(order) => order.id}
        onOpen={(order) => router.push(`${ORDERS}/${order.id}`)}
        caption="Sales orders"
        exportName="sales-orders"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search number, company or their order no.",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...SALES_ORDER_STATUSES.map((status) => ({
                    value: status,
                    label: SALES_ORDER_STATUS_LABELS[status],
                  })),
                ],
                onChange: (status) => update({ status }),
              },
              {
                key: "open",
                label: "Delivery",
                value: state.filters.open ?? "",
                options: [
                  { value: "", label: "All orders" },
                  { value: "true", label: "Waiting for a challan" },
                ],
                onChange: (open) => update({ open }),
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
              <span className="font-mono">{order.number}</span>
              <OrderStatusBadge status={order.status} />
            </div>
            <span className="flex flex-wrap justify-between gap-x-2 text-sm">
              <span className="text-muted-foreground">{order.customer.name}</span>
              <Money value={paisa(order.totalPaisa)} />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={ClipboardList}
            title={screen.filtered ? "No orders match" : "No sales orders yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Orders come from here, the business portal, field reps and accepted quotes."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
    </>
  );
}

function OrderFormView({
  order,
  company: initialCompany,
}: {
  order?: SalesOrderDto;
  company: BusinessCustomerDto | null;
}) {
  const router = useRouter();
  const mutation = useB2bMutation<SalesOrderDto>();
  const [id] = useState(uuidv7);
  const [company, setCompany] = useState<BusinessCustomerDto | null>(initialCompany);
  const [addressId, setAddressId] = useState(
    order?.address?.id ?? defaultAddressId(initialCompany),
  );
  const [requestedDate, setRequestedDate] = useState(order?.requestedDate ?? "");
  const [customerRef, setCustomerRef] = useState(order?.customerRef ?? "");
  const [notes, setNotes] = useState(order?.notes ?? "");
  const [lines, setLines] = useState<DocLine[]>(order ? docLinesFrom(order.lines) : []);
  const [confirm, setConfirm] = useState(true);
  const [tried, setTried] = useState(false);
  const [touched, setTouched] = useState(false);
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const problems: Record<string, string> = {
    ...docLineProblems(lines),
    ...(company ? {} : { company: "Choose the company" }),
  };
  const shown = (key: string) => (tried ? problems[key] : undefined);
  const touch = () => setTouched(true);

  const submit = () => {
    setTried(true);
    if (Object.keys(problems).length > 0 || !company) {
      setFormError("Check the fields marked in red.");
      return;
    }
    setFormError(null);
    const body = {
      addressId: addressId || null,
      requestedDate: requestedDate || null,
      customerRef: customerRef.trim() || null,
      notes: notes.trim() || null,
      lines: docLinesBody(lines),
    };
    mutation.mutate(
      order
        ? { method: "patch", path: `/b2b/sales-orders/${order.id}`, body }
        : {
            method: "post",
            path: "/b2b/sales-orders",
            body: { id, customerId: company.id, confirm, ...body },
          },
      {
        onSuccess: (result) => {
          setSaved(true);
          toast.success(order ? "Order saved" : `Sales order ${result.number} made`);
          router.push(`${ORDERS}/${result.id}`);
        },
        onError: (error) => setFormError(errorMessage(error)),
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
      submitLabel={order ? "Save order" : "Make order"}
      onCancel={() => router.push(order ? `${ORDERS}/${order.id}` : ORDERS)}
      error={<FormError message={formError} />}
    >
      <FormSection
        title="Company"
        description="Prices come from the company's price list; its terms and credit are checked when the order is confirmed."
      >
        <Field id="order-company" label="Company" required error={shown("company")}>
          {order ? (
            <p className="text-sm">{order.customer.name}</p>
          ) : (
            <CompanyPicker
              id="order-company"
              value={company}
              onChange={(next) => {
                touch();
                setCompany(next);
                setAddressId(defaultAddressId(next));
              }}
              invalid={Boolean(shown("company"))}
            />
          )}
        </Field>
        <Field id="order-address" label="Deliver to">
          <AddressSelect
            id="order-address"
            company={company}
            value={addressId}
            onChange={(value) => {
              touch();
              setAddressId(value);
            }}
          />
        </Field>
        <Field id="order-date" label="Wanted on" hint="Leave empty for any day.">
          <Input
            id="order-date"
            type="date"
            value={requestedDate}
            onChange={(event) => {
              touch();
              setRequestedDate(event.target.value);
            }}
          />
        </Field>
        <Field id="order-ref" label="Their order number" hint="The buyer's own PO number, if any.">
          <Input
            id="order-ref"
            value={customerRef}
            onChange={(event) => {
              touch();
              setCustomerRef(event.target.value);
            }}
          />
        </Field>
      </FormSection>
      <FormSection
        title="Products"
        description="Leave the agreed price empty to charge the company's own price."
      >
        <div className="md:col-span-2">
          <DocLinesEditor
            lines={lines}
            onChange={(next) => {
              touch();
              setLines(next);
            }}
            problem={shown}
          />
        </div>
      </FormSection>
      <FormSection title="Notes">
        <Field
          id="order-notes"
          label="Notes"
          hint="Printed on the challans."
          className="md:col-span-2"
        >
          <Textarea
            id="order-notes"
            rows={2}
            value={notes}
            onChange={(event) => {
              touch();
              setNotes(event.target.value);
            }}
          />
        </Field>
        {order ? null : (
          <label className="flex items-start gap-2 text-sm md:col-span-2">
            <Checkbox
              checked={confirm}
              onCheckedChange={(checked) => {
                touch();
                setConfirm(checked === true);
              }}
            />
            <span className="flex flex-col">
              <span className="font-medium">Confirm the order now</span>
              <span className="text-xs text-muted-foreground">
                Untick to keep it as a draft to change before it is confirmed.
              </span>
            </span>
          </label>
        )}
      </FormSection>
    </FormLayout>
  );
}

export function OrderNew() {
  const params = useSearchParams();
  const customerId = params.get("customerId") ?? "";
  return (
    <>
      <PageHeader
        title="New sales order"
        breadcrumbs={[{ label: "Sales orders", href: ORDERS }, { label: "New" }]}
      />
      {customerId ? <OrderNewFor customerId={customerId} /> : <OrderFormView company={null} />}
    </>
  );
}

function OrderNewFor({ customerId }: { customerId: string }) {
  const company = useBusinessCustomer(customerId);
  if (company.isPending) return <PageSkeleton />;
  return <OrderFormView company={company.data ?? null} />;
}

export function OrderEdit({ id }: { id: string }) {
  const query = useSalesOrder(id);
  const company = useBusinessCustomer(query.data?.customer.id ?? "");
  const crumbs = [{ label: "Sales orders", href: ORDERS }];
  if (!query.data || company.isPending)
    return (
      <>
        <PageHeader title="Edit sales order" breadcrumbs={crumbs} />
        {query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : (
          <PageSkeleton />
        )}
      </>
    );
  return (
    <>
      <PageHeader
        title={`Edit sales order ${query.data.number}`}
        breadcrumbs={[
          ...crumbs,
          { label: query.data.number, href: `${ORDERS}/${id}` },
          { label: "Edit" },
        ]}
      />
      {query.data.status === "draft" ? (
        <OrderFormView order={query.data} company={company.data ?? null} />
      ) : (
        <Alert tone="info" title="This order is confirmed">
          Only a draft order can be changed. Close it, or cancel it if nothing has left, and make a
          new one.
        </Alert>
      )}
    </>
  );
}

export function OrderPage({ id }: { id: string }) {
  const query = useSalesOrder(id);
  if (!query.data)
    return (
      <>
        <PageHeader title="Sales order" breadcrumbs={[{ label: "Sales orders", href: ORDERS }]} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <OrderDocument order={query.data} />;
}

interface OrderMove {
  readonly label: string;
  readonly done: string;
  readonly ask?: { readonly title: string; readonly description: string; readonly reason: boolean };
  readonly destructive?: boolean;
}

const ORDER_MOVE_UI: Readonly<Record<SalesOrderAction, OrderMove>> = {
  confirm: { label: "Confirm order", done: "confirmed" },
  close: {
    label: "Close order",
    done: "closed",
    ask: {
      title: "Close the order?",
      description:
        "Whatever is not delivered yet is no longer owed, and no more challans can be made.",
      reason: false,
    },
  },
  cancel: {
    label: "Cancel order",
    done: "cancelled",
    destructive: true,
    ask: {
      title: "Cancel the order?",
      description: "Nothing has left on a challan yet. Say why; the reason is kept on the order.",
      reason: true,
    },
  },
};

function deliveredText(line: SalesOrderLineDto) {
  return `${formatQty(milliQty(line.deliveredMilli))} ${line.variant.unitCode}`;
}

function OrderDocument({ order }: { order: SalesOrderDto }) {
  const { can } = useSession();
  const mutation = useB2bMutation<SalesOrderDto>();
  const [asking, setAsking] = useState<SalesOrderAction | null>(null);
  const manage = can("sales_order.manage");
  const run = (action: SalesOrderAction, reason: string) =>
    mutation.mutate(
      {
        method: "post",
        path: `/b2b/sales-orders/${order.id}/${action}`,
        body: reason ? { reason } : {},
      },
      {
        onSuccess: () => {
          toast.success(`Sales order ${order.number} ${ORDER_MOVE_UI[action].done}`);
          setAsking(null);
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  const moves = manage ? orderMoves(order) : [];
  const asked = asking ? ORDER_MOVE_UI[asking] : null;
  return (
    <>
      <DocumentPage
        title={`Sales order ${order.number}`}
        breadcrumbs={[{ label: "Sales orders", href: ORDERS }, { label: order.number }]}
        status={<OrderStatusBadge status={order.status} />}
        facts={[
          {
            label: "Company",
            value: (
              <Link href={`${B2B_ROOT}/customers/${order.customer.id}`} className="hover:underline">
                {order.customer.name}
              </Link>
            ),
          },
          {
            label: "Wanted on",
            value: order.requestedDate ? formatDate(order.requestedDate) : "Any day",
          },
          ...(order.customerRef ? [{ label: "Their order no.", value: order.customerRef }] : []),
          { label: "Total", value: <Money value={paisa(order.totalPaisa)} /> },
          { label: "Delivered", value: <Money value={paisa(order.deliveredPaisa)} /> },
        ]}
        primaryAction={<OrderPrimary order={order} />}
        actions={moves.map((action) => ({
          label: ORDER_MOVE_UI[action].label,
          destructive: ORDER_MOVE_UI[action].destructive,
          onSelect: () => (ORDER_MOVE_UI[action].ask ? setAsking(action) : run(action, "")),
        }))}
        tabs={[
          {
            value: "lines",
            label: `Lines (${order.lines.length})`,
            content: (
              <div className="flex flex-col gap-4">
                <DocLinesTable
                  lines={order.lines}
                  totalPaisa={order.totalPaisa}
                  extra={{
                    header: "Delivered",
                    cell: (line) => {
                      const match = order.lines.find((entry) => entry.id === line.id);
                      return match ? deliveredText(match) : "—";
                    },
                  }}
                />
                <OrderFactsList order={order} />
              </div>
            ),
          },
          {
            value: "challans",
            label: `Challans (${order.challans.length})`,
            content: <OrderChallans order={order} />,
          },
        ]}
        timeline={{ entityType: "sales_order", entityId: order.id }}
      />
      <ConfirmDialog
        open={asked !== null}
        onOpenChange={(open) => (open ? null : setAsking(null))}
        title={asked?.ask?.title ?? ""}
        description={asked?.ask?.description ?? ""}
        confirmLabel={asked?.label ?? "Confirm"}
        destructive={asked?.destructive ?? false}
        requireReason={asked?.ask?.reason ?? false}
        pending={mutation.isPending}
        onConfirm={(reason) => (asking ? run(asking, reason) : undefined)}
      />
    </>
  );
}

function OrderPrimary({ order }: { order: SalesOrderDto }) {
  const { can } = useSession();
  if (orderIsOpen(order) && can("challan.create"))
    return (
      <Button asChild>
        <Link href={`${CHALLANS}/new?orderId=${order.id}`}>
          <Truck aria-hidden />
          Make a challan
        </Link>
      </Button>
    );
  if (order.status !== "draft" || !can("sales_order.manage")) return null;
  return (
    <Button asChild>
      <Link href={`${ORDERS}/${order.id}/edit`}>
        <Pencil aria-hidden />
        Edit
      </Link>
    </Button>
  );
}

function OrderFactsList({ order }: { order: SalesOrderDto }) {
  const rows: { label: string; value: ReactNode }[] = [
    {
      label: "Deliver to",
      value: order.address
        ? `${order.address.label} · ${addressLine(order.address.address) ?? ""}`
        : "No address",
    },
    { label: "Made", value: `${SOURCE_LABELS[order.source]}, ${formatDateTime(order.createdAt)}` },
    ...(order.quote
      ? [
          {
            label: "Quote",
            value: (
              <Link href={`${QUOTES}/${order.quote.id}`} className="font-mono hover:underline">
                {order.quote.number}
              </Link>
            ),
          },
        ]
      : []),
    ...(order.salesRep ? [{ label: "Sales rep", value: order.salesRep.name }] : []),
    ...(order.confirmedAt
      ? [{ label: "Confirmed", value: formatDateTime(order.confirmedAt) }]
      : []),
    ...(order.notes ? [{ label: "Notes", value: order.notes }] : []),
  ];
  return (
    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
      {rows.map((row) => (
        <div key={row.label} className="contents">
          <dt className="text-muted-foreground">{row.label}</dt>
          <dd className="whitespace-pre-line">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function OrderChallans({ order }: { order: SalesOrderDto }) {
  if (order.challans.length === 0)
    return (
      <EmptyState
        icon={Truck}
        title="No challans yet"
        description={
          orderIsOpen(order)
            ? "Make a challan for what leaves on the next truck; its tax invoice is raised with it."
            : "Challans are made once the order is confirmed."
        }
      />
    );
  return (
    <ul className="flex flex-col divide-y rounded-lg border" aria-label="Challans">
      {order.challans.map((challan) => (
        <li key={challan.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
          <span className="flex flex-col">
            <Link href={`${CHALLANS}/${challan.id}`} className="font-mono hover:underline">
              {challan.number}
            </Link>
            <span className="text-xs text-muted-foreground">
              {formatDateTime(challan.issuedAt)}
              {challan.invoiceNo ? ` · invoice ${challan.invoiceNo}` : ""}
            </span>
          </span>
          <span className="flex items-center gap-3">
            <ChallanStatusBadge status={challan.status} />
            <Money value={paisa(challan.totalPaisa)} />
          </span>
        </li>
      ))}
    </ul>
  );
}
