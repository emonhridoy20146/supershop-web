"use client";

import {
  formatQty,
  milliQty,
  ORDER_SCHEDULE_FREQUENCIES,
  ORDER_SCHEDULE_FREQUENCY_LABELS,
  ORDER_SCHEDULE_STATUS_LABELS,
  ORDER_SCHEDULE_STATUSES,
  SUBSTITUTION_PREFERENCE_LABELS,
  type OrderScheduleDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { CalendarSync } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import type { HeaderAction } from "@/components/page-header";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { useSession } from "@/features/auth/session";
import { FULFILMENT_SHORT } from "@/features/orders/board";
import { ORDER_PAYMENT_LABELS } from "@/features/orders/online-payment";
import { DetailList } from "@/features/online-payments/shared-ui";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { addressLine } from "@/features/store/address";
import { formatDate, formatDateTime } from "@/lib/format";
import { scheduleKeys, useStaffSchedule, useStaffScheduleAction } from "./api";
import { Runs } from "./runs";
import {
  cadenceText,
  SCHEDULE_ACTION_LABELS,
  scheduleActions,
  SCHEDULE_STATUS_TONES,
  type ScheduleAction,
} from "./model";

const ANY = "any";
const fromAny = (value: string) => (value === ANY ? "" : value);
const ROOT = "/online-orders/schedules";

function Status({ schedule }: { schedule: Pick<OrderScheduleDto, "status"> }) {
  return (
    <Badge tone={SCHEDULE_STATUS_TONES[schedule.status]}>
      {ORDER_SCHEDULE_STATUS_LABELS[schedule.status]}
    </Badge>
  );
}

/** The next order's day, marked when the customer skipped it. */
function NextRun({ schedule }: { schedule: OrderScheduleDto }) {
  if (!schedule.nextRunOn) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="flex flex-col">
      <span>{formatDate(schedule.nextRunOn)}</span>
      {schedule.skipNext ? <span className="text-xs text-muted-foreground">Skipped</span> : null}
    </span>
  );
}

/** ONL-17: every customer's scheduled and recurring orders, by the day they next run. */
export function OrderSchedulesList() {
  const router = useRouter();
  const screen = useListScreen<OrderScheduleDto>({
    screen: "orders.schedules",
    path: "/order-schedules",
    queryKey: (query) => [...scheduleKeys.staff, "list", query],
    sort: "nextRunOn",
    filters: { status: "", frequency: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<OrderScheduleDto>[] = [
    {
      id: "name",
      header: "Order",
      cell: ({ row }) => (
        <span className="flex flex-col gap-0.5">
          <span className="font-medium">{row.original.name}</span>
          <span className="text-xs text-muted-foreground">
            {row.original.customer.name} · {row.original.customer.code}
          </span>
        </span>
      ),
      meta: {
        label: "Order",
        csv: (schedule) => `${schedule.name} (${schedule.customer.code})`,
      },
    },
    {
      id: "frequency",
      header: "How often",
      cell: ({ row }) => cadenceText(row.original.frequency, row.original.nextRunOn),
      meta: {
        label: "How often",
        csv: (schedule) => ORDER_SCHEDULE_FREQUENCY_LABELS[schedule.frequency],
      },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => <Status schedule={row.original} />,
      meta: { label: "Status", csv: (schedule) => ORDER_SCHEDULE_STATUS_LABELS[schedule.status] },
    },
    {
      id: "fulfilment",
      header: "How it comes",
      cell: ({ row }) => FULFILMENT_SHORT[row.original.fulfilment],
      meta: {
        label: "How it comes",
        lowPriority: true,
        csv: (schedule) => FULFILMENT_SHORT[schedule.fulfilment],
      },
    },
    {
      id: "lines",
      header: "Products",
      cell: ({ row }) => row.original.lines.length,
      meta: {
        label: "Products",
        align: "right",
        lowPriority: true,
        csv: (schedule) => String(schedule.lines.length),
      },
    },
    {
      id: "branch",
      header: "Branch",
      cell: ({ row }) => row.original.branch.code,
      meta: { label: "Branch", lowPriority: true, csv: (schedule) => schedule.branch.code },
    },
    {
      id: "nextRunOn",
      header: "Next order",
      cell: ({ row }) => <NextRun schedule={row.original} />,
      meta: {
        label: "Next order",
        sortField: "nextRunOn",
        csv: (schedule) => schedule.nextRunOn ?? "",
      },
    },
  ];
  return (
    <>
      <PageHeader
        title="Scheduled orders"
        description="Customers' regular orders from the website. Each is placed at 6:15 in the morning on its day as an ordinary online order, at that day's prices and stock."
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(schedule) => schedule.id}
        caption="Scheduled orders"
        exportName="scheduled-orders"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Name or customer",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || ANY,
                options: [
                  { value: ANY, label: "Any status" },
                  ...ORDER_SCHEDULE_STATUSES.map((status) => ({
                    value: status,
                    label: ORDER_SCHEDULE_STATUS_LABELS[status],
                  })),
                ],
                onChange: (value) => update({ status: fromAny(value) }),
              },
              {
                key: "frequency",
                label: "How often",
                value: state.filters.frequency || ANY,
                options: [
                  { value: ANY, label: "Any frequency" },
                  ...ORDER_SCHEDULE_FREQUENCIES.map((frequency) => ({
                    value: frequency,
                    label: ORDER_SCHEDULE_FREQUENCY_LABELS[frequency],
                  })),
                ],
                onChange: (value) => update({ frequency: fromAny(value) }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        onOpen={(schedule) => router.push(`${ROOT}/${schedule.id}`)}
        renderCard={(schedule) => (
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <span className="font-medium">{schedule.name}</span>
              <Status schedule={schedule} />
            </div>
            <span className="text-sm text-muted-foreground">
              {schedule.customer.name} · {cadenceText(schedule.frequency, schedule.nextRunOn)}
            </span>
            <span className="text-xs text-muted-foreground">
              {schedule.nextRunOn ? `Next ${formatDate(schedule.nextRunOn)}` : "No next order"}
              {schedule.skipNext ? " (skipped)" : ""}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={CalendarSync}
            title={screen.filtered ? "No scheduled orders match" : "No scheduled orders yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Customers set them up from their cart on the website."
            }
          />
        }
      />
    </>
  );
}

/** ONL-17: one customer's scheduled order, its runs, and stopping or pausing it with a reason. */
export function OrderSchedulePage({ id }: { id: string }) {
  const query = useStaffSchedule(id);
  const crumbs = [{ label: "Scheduled orders", href: ROOT }];
  if (!query.data)
    return (
      <>
        <PageHeader title="Scheduled order" breadcrumbs={crumbs} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <ScheduleDocument schedule={query.data} />;
}

const ACTION_DONE: Readonly<Record<ScheduleAction, string>> = {
  pause: "Paused",
  resume: "Resumed",
  skip: "The next order is skipped",
  unskip: "The next order will be placed",
  cancel: "Stopped",
};

function ScheduleDocument({ schedule }: { schedule: OrderScheduleDto }) {
  const { can } = useSession();
  const act = useStaffScheduleAction(schedule.id);
  const [action, setAction] = useState<ScheduleAction | null>(null);
  const allowed = can("order.manage") ? scheduleActions(schedule) : [];
  const actions: HeaderAction[] = allowed.map((entry) => ({
    label: SCHEDULE_ACTION_LABELS[entry],
    onSelect: () => setAction(entry),
    ...(entry === "cancel" ? { destructive: true } : {}),
  }));
  return (
    <>
      <DocumentPage
        title={schedule.name}
        breadcrumbs={[{ label: "Scheduled orders", href: ROOT }, { label: schedule.name }]}
        status={<Status schedule={schedule} />}
        facts={[
          {
            label: "Customer",
            value: (
              <Link
                href={`/customers/${schedule.customer.id}`}
                className="text-primary underline-offset-4 hover:underline"
              >
                {schedule.customer.name} ({schedule.customer.code})
              </Link>
            ),
          },
          { label: "How often", value: cadenceText(schedule.frequency, schedule.nextRunOn) },
          {
            label: "Next order",
            value: schedule.nextRunOn
              ? `${formatDate(schedule.nextRunOn)}${schedule.skipNext ? " (skipped)" : ""}`
              : "None",
          },
          { label: "Branch", value: schedule.branch.name },
        ]}
        actions={actions}
        tabs={[
          {
            value: "details",
            label: "Details",
            content: <Details schedule={schedule} />,
          },
          {
            value: "runs",
            label: `Runs (${schedule.runs.length})`,
            content: (
              <Runs schedule={schedule} orderHref={(orderId) => `/online-orders/${orderId}`} />
            ),
          },
        ]}
        timeline={{ entityType: "order_schedule", entityId: schedule.id }}
      />
      <ConfirmDialog
        open={action !== null}
        onOpenChange={(open) => (open ? null : setAction(null))}
        title={action ? `${SCHEDULE_ACTION_LABELS[action]}: ${schedule.name}?` : ""}
        description="The customer sees the change on their account. Say why for the activity log."
        confirmLabel={action ? SCHEDULE_ACTION_LABELS[action] : "Confirm"}
        destructive={action === "cancel"}
        requireReason
        pending={act.isPending}
        onConfirm={(reason) => {
          if (!action) return;
          act.mutate(
            { action, reason },
            {
              onSuccess: () => {
                toast.success(ACTION_DONE[action]);
                setAction(null);
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          );
        }}
      />
    </>
  );
}

function Details({ schedule }: { schedule: OrderScheduleDto }) {
  return (
    <div className="flex flex-col gap-4">
      {schedule.skipNext && schedule.nextRunOn ? (
        <Alert tone="info" title={`No order on ${formatDate(schedule.nextRunOn)}`}>
          The customer skipped it; the one after is placed as usual.
        </Alert>
      ) : null}
      <DetailList
        rows={[
          { label: "How it comes", value: FULFILMENT_SHORT[schedule.fulfilment] },
          {
            label: "Address",
            value: schedule.address
              ? addressLine({ ...schedule.address, landmark: undefined })
              : `Pickup at ${schedule.branch.name}`,
          },
          {
            label: "Delivery time",
            value: schedule.slot
              ? `${schedule.slot.startTime}–${schedule.slot.endTime}`
              : "Any open time",
          },
          { label: "Payment", value: ORDER_PAYMENT_LABELS[schedule.paymentMethod] },
          {
            label: "If something runs out",
            value: SUBSTITUTION_PREFERENCE_LABELS[schedule.substitutionPreference],
          },
          { label: "Last order on", value: schedule.endsOn ? formatDate(schedule.endsOn) : "—" },
          { label: "Note", value: schedule.note ?? "—" },
          { label: "Set up", value: formatDateTime(schedule.createdAt) },
        ]}
      />
      <ol className="divide-y rounded-lg border" aria-label="Products in the order">
        {schedule.lines.map((line) => (
          <li key={line.variantId} className="flex justify-between gap-3 p-3 text-sm">
            <span className="flex min-w-0 flex-col">
              <span className="break-words">{line.name}</span>
              <span className="font-mono text-xs text-muted-foreground">{line.sku}</span>
            </span>
            <span className="tabular-nums">× {formatQty(milliQty(line.qtyMilli))}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
