"use client";

import {
  formatBdPhone,
  ORDER_SOURCE_LABELS,
  ORDER_SOURCES,
  ORDER_STATUS_LABELS,
  ORDER_STATUSES,
  formatTakaPlain,
  paisa,
  type OrderDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Bike,
  ClipboardList,
  MessageCircle,
  MessageSquareWarning,
  PackageOpen,
  Phone,
  Plus,
  Settings2,
  Store,
  Truck,
  Wallet,
  Route,
  Timer,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader, type HeaderAction } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDate, formatDateTime, formatEta } from "@/lib/format";
import { isLate, orderKeys, ORDER_STATUS_TONES, overdueText, whenText } from "./api";
import { ORDER_PAYMENT_SHORT } from "./online-payment";

export function OrderStatusBadge({ status }: { status: OrderDto["status"] }) {
  return <Badge tone={ORDER_STATUS_TONES[status]}>{ORDER_STATUS_LABELS[status]}</Badge>;
}

/** ONL-20/21: the slot or speed, the expected time, and whether it is late. */
function WhenCell({ order }: { order: OrderDto }) {
  const late = isLate(order);
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5">
      {whenText(order, formatDate)}
      {order.etaAt ? (
        <span className={late ? "text-destructive-strong" : "text-muted-foreground"}>
          {late ? "late, " : ""}by {formatEta(order.etaAt)}
        </span>
      ) : null}
      {order.overdue && order.overdue.length > 0 ? (
        <Badge tone="destructive">{overdueText(order.overdue)}</Badge>
      ) : null}
    </span>
  );
}

/** Delivery, pickup or courier, in one word. */
export const FULFILMENT_SHORT: Readonly<Record<OrderDto["fulfilment"], string>> = {
  delivery: "Delivery",
  pickup: "Pickup",
  courier: "Courier",
};

function FulfilmentIcon({ fulfilment }: { fulfilment: OrderDto["fulfilment"] }) {
  const Icon = { delivery: Bike, pickup: Store, courier: Truck }[fulfilment];
  return <Icon className="size-3.5 text-muted-foreground" aria-hidden />;
}

/** "Delivery · Phone" — how it goes out and where it came from. */
export function orderKind(order: Pick<OrderDto, "fulfilment" | "source">): string {
  return `${FULFILMENT_SHORT[order.fulfilment]} · ${ORDER_SOURCE_LABELS[order.source]}`;
}

/** ONL-05: the online-order board — open orders first, then any status, by slot or time. */
export function OrderBoard() {
  const router = useRouter();
  const { can, activeBranch } = useSession();
  const screen = useListScreen<OrderDto>({
    screen: "orders.board",
    path: "/orders",
    queryKey: (query) => orderKeys.list({ ...query, branch: activeBranch?.id ?? null }),
    sort: "-placedAt",
    filters: { status: "open", fulfilment: "", source: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<OrderDto>[] = [
    {
      id: "number",
      header: "Order",
      cell: ({ row }) => (
        <span className="flex flex-col gap-0.5">
          <Link
            href={`/online-orders/${row.original.id}`}
            className="font-mono text-sm font-medium hover:underline"
            onClick={(event) => event.stopPropagation()}
          >
            {row.original.number}
          </Link>
          <span className="text-xs text-muted-foreground">
            {formatDateTime(row.original.placedAt)}
          </span>
        </span>
      ),
      meta: { label: "Order", sortField: "placedAt", csv: (entry) => entry.number },
    },
    {
      id: "customer",
      header: "Customer",
      cell: ({ row }) => (
        <span className="flex flex-col gap-0.5">
          <span>{row.original.contactName}</span>
          <span className="text-xs text-muted-foreground">
            {formatBdPhone(row.original.contactPhone)}
          </span>
        </span>
      ),
      meta: { label: "Customer", csv: (entry) => `${entry.contactName} ${entry.contactPhone}` },
    },
    {
      id: "slot",
      header: "When",
      cell: ({ row }) => <WhenCell order={row.original} />,
      meta: {
        label: "When",
        sortField: "slotDate",
        csv: (entry) => whenText(entry, formatDate),
      },
    },
    {
      id: "kind",
      header: "How",
      cell: ({ row }) => orderKind(row.original),
      meta: { label: "How", lowPriority: true, csv: (entry) => orderKind(entry) },
    },
    {
      id: "total",
      header: "Total",
      cell: ({ row }) => (
        <span className="flex flex-col items-end gap-0.5">
          <Money value={paisa(row.original.totalPaisa)} />
          <span className="text-xs text-muted-foreground">
            {ORDER_PAYMENT_SHORT[row.original.paymentMethod]} · {row.original.items.length} line
            {row.original.items.length === 1 ? "" : "s"}
          </span>
        </span>
      ),
      meta: {
        label: "Total",
        align: "right",
        csv: (entry) => formatTakaPlain(paisa(entry.totalPaisa)),
      },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => (
        <span className="flex flex-col gap-0.5">
          <OrderStatusBadge status={row.original.status} />
          {row.original.assignedTo ? (
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <Bike className="size-3" aria-hidden />
              {row.original.assignedTo.name}
            </span>
          ) : null}
        </span>
      ),
      meta: { label: "Status", csv: (entry) => ORDER_STATUS_LABELS[entry.status] },
    },
  ];
  const actions: HeaderAction[] = [
    ...(can("order.deliver")
      ? [
          {
            label: "My deliveries",
            icon: Bike,
            onSelect: () => router.push("/online-orders/deliveries"),
          },
        ]
      : []),
    ...(can("delivery_zone.manage") || can("storefront.manage")
      ? [
          {
            label: "Shop set-up",
            icon: Settings2,
            onSelect: () =>
              router.push(
                can("delivery_zone.manage") ? "/online-orders/zones" : "/online-orders/banners",
              ),
          },
        ]
      : []),
    ...(can("order.create")
      ? [
          {
            label: "WhatsApp orders",
            icon: MessageCircle,
            onSelect: () => router.push("/online-orders/whatsapp"),
          },
        ]
      : []),
    {
      label: "Dark store",
      icon: Timer,
      onSelect: () => router.push("/online-orders/dark-store"),
    },
    {
      label: "Rider trips",
      icon: Route,
      onSelect: () => router.push("/online-orders/trips"),
    },
    {
      label: "Problem reports",
      icon: MessageSquareWarning,
      onSelect: () => router.push("/online-orders/problems"),
    },
    ...(can("pos.access")
      ? [
          {
            label: "Cash from riders",
            icon: Wallet,
            onSelect: () => router.push("/online-orders/cod"),
          },
        ]
      : []),
    ...(can("order.manage") || can("report.cashier")
      ? [
          {
            label: "Hand-ins and differences",
            icon: ClipboardList,
            onSelect: () => router.push("/online-orders/cod-deposits"),
          },
        ]
      : []),
  ];
  return (
    <>
      <PageHeader
        title="Online orders"
        description="Orders from the website, the app and the phone: confirm, pick, pack, send out and settle the cash."
        primaryAction={
          can("order.create") ? (
            <Button asChild>
              <Link href="/online-orders/new">
                <Plus aria-hidden />
                Phone order
              </Link>
            </Button>
          ) : undefined
        }
        actions={actions}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        caption="Online orders"
        exportName="online-orders"
        onOpen={(entry) => router.push(`/online-orders/${entry.id}`)}
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search number, name or phone",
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
                value: state.filters.status || "any",
                options: [
                  { value: "open", label: "Still to do" },
                  { value: "any", label: "Any status" },
                  ...ORDER_STATUSES.map((status) => ({
                    value: status,
                    label: ORDER_STATUS_LABELS[status],
                  })),
                ],
                onChange: (value) => update({ status: value === "any" ? "" : value }),
              },
              {
                key: "fulfilment",
                label: "How",
                value: state.filters.fulfilment || "any",
                options: [
                  { value: "any", label: "Any way" },
                  { value: "delivery", label: "Delivery" },
                  { value: "pickup", label: "Pickup" },
                  { value: "courier", label: "Courier" },
                ],
                onChange: (value) => update({ fulfilment: value === "any" ? "" : value }),
              },
              {
                key: "source",
                label: "From",
                value: state.filters.source || "any",
                options: [
                  { value: "any", label: "Every source" },
                  ...ORDER_SOURCES.map((source) => ({
                    value: source,
                    label: ORDER_SOURCE_LABELS[source],
                  })),
                ],
                onChange: (value) => update({ source: value === "any" ? "" : value }),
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
              <span className="font-mono text-sm font-medium">{entry.number}</span>
              <OrderStatusBadge status={entry.status} />
            </div>
            <span className="flex items-center gap-1 text-sm">
              <FulfilmentIcon fulfilment={entry.fulfilment} />
              {entry.contactName}
              {entry.source !== "web" && entry.source !== "app" ? (
                <Phone className="size-3.5 text-muted-foreground" aria-label="Phone order" />
              ) : null}
            </span>
            <span className="text-sm text-muted-foreground">
              <WhenCell order={entry} /> · <Money value={paisa(entry.totalPaisa)} />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={PackageOpen}
            title={screen.filtered ? "No orders match" : "No orders to work on"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "New orders from the website and the phone appear here."
            }
          />
        }
      />
    </>
  );
}
