"use client";

import {
  COURIER_BOOKING_STATUS_LABELS,
  COURIER_BOOKING_STATUSES,
  COURIER_PROVIDER_LABELS,
  COURIER_PROVIDERS,
  formatTakaPlain,
  paisa,
  type CourierBookingDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Truck } from "lucide-react";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDateTime } from "@/lib/format";
import { courierKeys, useBooking } from "./api";
import { BookingDetails, ParcelButtons, Tracking, useParcelActions } from "./parcel";
import { BookingStatus } from "./shared-ui";

const ANY = "any";
const fromAny = (value: string) => (value === ANY ? "" : value);
const ROOT = "/couriers";
const YES = "true";

function Remitted({ booking }: { booking: CourierBookingDto }) {
  if (booking.remittanceId) return <>Remitted</>;
  return (
    <span className="text-muted-foreground">{booking.codPaisa === 0 ? "No cash" : "Not yet"}</span>
  );
}

/** INT-03, ONL-18: every parcel handed to a courier, where it is and the cash it carries. */
export function CourierBookingsList() {
  const router = useRouter();
  const screen = useListScreen<CourierBookingDto>({
    screen: "couriers.bookings",
    path: "/couriers/bookings",
    queryKey: (query) => [...courierKeys.bookings, "list", query],
    sort: "-createdAt",
    filters: { courier: "", status: "", unremitted: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<CourierBookingDto>[] = [
    {
      id: "order",
      header: "Order",
      cell: ({ row }) => (
        <span className="flex flex-col gap-0.5">
          <span className="font-mono whitespace-nowrap">{row.original.order.number}</span>
          <span className="text-xs text-muted-foreground">{row.original.recipient.name}</span>
        </span>
      ),
      meta: { label: "Order", csv: (booking) => booking.order.number },
    },
    {
      id: "courier",
      header: "Courier",
      cell: ({ row }) => (
        <span className="flex flex-col gap-0.5">
          <span>{COURIER_PROVIDER_LABELS[row.original.courier]}</span>
          <span className="font-mono text-xs text-muted-foreground">
            {row.original.consignmentId ?? "—"}
          </span>
        </span>
      ),
      meta: {
        label: "Courier",
        csv: (booking) =>
          `${COURIER_PROVIDER_LABELS[booking.courier]} ${booking.consignmentId ?? ""}`,
      },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => <BookingStatus status={row.original.status} />,
      meta: { label: "Status", csv: (booking) => COURIER_BOOKING_STATUS_LABELS[booking.status] },
    },
    {
      id: "district",
      header: "To",
      cell: ({ row }) => row.original.recipient.district ?? "—",
      meta: { label: "To", lowPriority: true, csv: (booking) => booking.recipient.district ?? "" },
    },
    {
      id: "branch",
      header: "Branch",
      cell: ({ row }) => row.original.branch.code,
      meta: { label: "Branch", lowPriority: true, csv: (booking) => booking.branch.code },
    },
    {
      id: "remitted",
      header: "Cash paid to us",
      cell: ({ row }) => <Remitted booking={row.original} />,
      meta: {
        label: "Cash paid to us",
        lowPriority: true,
        csv: (booking) => (booking.remittanceId ? "yes" : "no"),
      },
    },
    {
      id: "cod",
      header: "Cash to collect",
      cell: ({ row }) => <Money value={paisa(row.original.codPaisa)} />,
      meta: {
        label: "Cash to collect",
        align: "right",
        sortField: "codPaisa",
        csv: (booking) => formatTakaPlain(paisa(booking.codPaisa)),
      },
    },
    {
      id: "createdAt",
      header: "Booked",
      cell: ({ row }) => formatDateTime(row.original.createdAt),
      meta: { label: "Booked", sortField: "createdAt", csv: (booking) => booking.createdAt },
    },
  ];
  return (
    <>
      <PageHeader
        title="Courier bookings"
        description="Parcels sent with Pathao, Steadfast, RedX and Paperfly for orders outside the delivery zones. Tracking updates on its own; the cash they collect comes back with each courier's remittance."
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(booking) => booking.id}
        caption="Courier bookings"
        exportName="courier-bookings"
        toolbar={
          <FilterBar
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || ANY,
                options: [
                  { value: ANY, label: "Any status" },
                  ...COURIER_BOOKING_STATUSES.map((status) => ({
                    value: status,
                    label: COURIER_BOOKING_STATUS_LABELS[status],
                  })),
                ],
                onChange: (value) => update({ status: fromAny(value) }),
              },
              {
                key: "courier",
                label: "Courier",
                value: state.filters.courier || ANY,
                options: [
                  { value: ANY, label: "Any courier" },
                  ...COURIER_PROVIDERS.map((courier) => ({
                    value: courier,
                    label: COURIER_PROVIDER_LABELS[courier],
                  })),
                ],
                onChange: (value) => update({ courier: fromAny(value) }),
              },
              {
                key: "unremitted",
                label: "Cash",
                value: state.filters.unremitted || ANY,
                options: [
                  { value: ANY, label: "Remitted or not" },
                  { value: YES, label: "Delivered, cash not paid to us yet" },
                ],
                onChange: (value) => update({ unremitted: fromAny(value) }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        onOpen={(booking) => router.push(`${ROOT}/${booking.id}`)}
        renderCard={(booking) => (
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <span className="font-mono">{booking.order.number}</span>
              <BookingStatus status={booking.status} />
            </div>
            <span className="flex flex-wrap justify-between gap-2 text-sm">
              <span className="text-muted-foreground">
                {COURIER_PROVIDER_LABELS[booking.courier]}
                {booking.recipient.district ? ` · ${booking.recipient.district}` : ""}
              </span>
              <Money value={paisa(booking.codPaisa)} />
            </span>
            <span className="text-xs text-muted-foreground">
              {formatDateTime(booking.createdAt)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Truck}
            title={screen.filtered ? "No bookings match" : "No courier bookings yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Courier orders are booked from their order page once packed."
            }
          />
        }
      />
    </>
  );
}

/** One parcel with its courier: tracking, cash, label, and what can still be done. */
export function CourierBookingPage({ id }: { id: string }) {
  const query = useBooking(id);
  const crumbs = [{ label: "Couriers", href: ROOT }];
  if (!query.data)
    return (
      <>
        <PageHeader title="Courier booking" breadcrumbs={crumbs} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <BookingDocument booking={query.data} />;
}

/** The order is booked again from its own page, so only the booking's own moves show here. */
const NO_BOOKING = () => undefined;

function BookingDocument({ booking }: { booking: CourierBookingDto }) {
  const order = {
    id: booking.order.id,
    number: booking.order.number,
    status: "packed" as const,
    courier: booking,
  };
  const actions = useParcelActions(order).filter((action) => action !== "book-again");
  return (
    <DocumentPage
      title={`Parcel of order ${booking.order.number}`}
      breadcrumbs={[{ label: "Couriers", href: ROOT }, { label: booking.order.number }]}
      status={<BookingStatus status={booking.status} />}
      facts={[
        { label: "Courier", value: COURIER_PROVIDER_LABELS[booking.courier] },
        { label: "Cash to collect", value: <Money value={paisa(booking.codPaisa)} /> },
        { label: "Booked", value: formatDateTime(booking.createdAt) },
      ]}
      tabs={[
        {
          value: "details",
          label: "Details",
          content: (
            <div className="flex flex-col gap-4">
              {booking.status === "failed" ? (
                <Alert tone="destructive" title="The courier did not take the parcel">
                  {booking.error ?? "No reason was given."} Book again from the order page.
                </Alert>
              ) : null}
              <ParcelButtons
                order={order}
                booking={booking}
                actions={actions}
                onBook={NO_BOOKING}
              />
              <BookingDetails booking={booking} showOrder />
            </div>
          ),
        },
        {
          value: "tracking",
          label: `Tracking (${booking.events.length})`,
          content: <Tracking booking={booking} />,
        },
      ]}
      timeline={{ entityType: "courier_booking", entityId: booking.id }}
    />
  );
}
