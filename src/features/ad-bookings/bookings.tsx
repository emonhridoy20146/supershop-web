"use client";

import {
  AD_BOOKING_STATUS_LABELS,
  AD_BOOKING_STATUSES,
  AD_PLACEMENT_LABELS,
  AD_PLACEMENTS,
  type AdBookingDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Megaphone, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { useListScreen } from "@/features/settings/list-screen";
import { adBookingKeys } from "./api";
import {
  AD_BOOKINGS,
  adBookingHref,
  branchesText,
  periodText,
  priceText,
  STATUS_TONES,
} from "./model";

/** ADS-01 (D-224): suppliers' ads booked on the screens and as sponsored products. */

export function AdBookingStatusBadge({
  booking,
}: {
  booking: Pick<AdBookingDto, "status" | "live">;
}) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Badge tone={STATUS_TONES[booking.status]}>{AD_BOOKING_STATUS_LABELS[booking.status]}</Badge>
      {booking.live ? <Badge tone="info">Running now</Badge> : null}
    </span>
  );
}

const statusCsv = (booking: AdBookingDto) =>
  `${AD_BOOKING_STATUS_LABELS[booking.status]}${booking.live ? " (running now)" : ""}`;

const columns: ColumnDef<AdBookingDto>[] = [
  {
    id: "number",
    header: "Booking",
    cell: ({ row }) => (
      <span className="flex min-w-40 flex-col">
        <Link
          href={adBookingHref(row.original.id)}
          className="font-mono font-medium underline-offset-4 hover:underline"
        >
          {row.original.number}
        </Link>
        <span className="text-sm text-muted-foreground">{row.original.name}</span>
      </span>
    ),
    meta: {
      label: "Booking",
      sortField: "number",
      csv: (booking) => `${booking.number} ${booking.name}`,
    },
  },
  {
    id: "supplier",
    header: "Supplier",
    cell: ({ row }) => row.original.supplier.name,
    meta: { label: "Supplier", csv: (booking) => booking.supplier.name },
  },
  {
    id: "placement",
    header: "Placement",
    cell: ({ row }) => AD_PLACEMENT_LABELS[row.original.placement],
    meta: { label: "Placement", csv: (booking) => AD_PLACEMENT_LABELS[booking.placement] },
  },
  {
    id: "startsOn",
    header: "Runs",
    cell: ({ row }) => <span className="text-sm">{periodText(row.original)}</span>,
    meta: { label: "Runs", sortField: "startsOn", csv: (booking) => periodText(booking) },
  },
  {
    id: "branches",
    header: "At",
    cell: ({ row }) => <span className="text-sm">{branchesText(row.original)}</span>,
    meta: { label: "At", lowPriority: true, csv: (booking) => branchesText(booking) },
  },
  {
    id: "price",
    header: "Price",
    cell: ({ row }) => <span className="text-sm">{priceText(row.original)}</span>,
    meta: { label: "Price", lowPriority: true, csv: (booking) => priceText(booking) },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <AdBookingStatusBadge booking={row.original} />,
    meta: { label: "Status", csv: statusCsv },
  },
];

export function AdBookings() {
  const router = useRouter();
  const { me, can } = useSession();
  const manage = can("ad_booking.manage");
  const screen = useListScreen<AdBookingDto>({
    screen: "marketing.ad-bookings",
    path: "/ad-bookings",
    queryKey: (query) => adBookingKeys.list(query),
    sort: "-startsOn",
    filters: { status: "", placement: "", live: "", branchId: "" },
  });
  const { state, update } = screen;
  const add = manage ? (
    <Button asChild>
      <Link href={`${AD_BOOKINGS}/new`}>
        <Plus aria-hidden />
        New booking
      </Link>
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Ad bookings"
        description="Ads suppliers pay for: pictures on the customer displays or in-store screens, and sponsored products in the shop and app. A booking plays only once it is booked, between its dates."
        primaryAction={add}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(booking) => booking.id}
        onOpen={(booking) => router.push(adBookingHref(booking.id))}
        caption="Ad bookings"
        exportName="ad-bookings"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search number, name or supplier",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  ...AD_BOOKING_STATUSES.map((value) => ({
                    value,
                    label: AD_BOOKING_STATUS_LABELS[value],
                  })),
                  { value: "", label: "Any status" },
                ],
                onChange: (status) => update({ status }),
              },
              {
                key: "placement",
                label: "Placement",
                value: state.filters.placement ?? "",
                options: [
                  ...AD_PLACEMENTS.map((value) => ({ value, label: AD_PLACEMENT_LABELS[value] })),
                  { value: "", label: "Any placement" },
                ],
                onChange: (placement) => update({ placement }),
              },
              {
                key: "live",
                label: "Running",
                value: state.filters.live ?? "",
                options: [
                  { value: "true", label: "Running now" },
                  { value: "false", label: "Not running now" },
                  { value: "", label: "Running or not" },
                ],
                onChange: (live) => update({ live }),
              },
              {
                key: "branchId",
                label: "Runs at",
                value: state.filters.branchId ?? "",
                options: [
                  ...me.branches.map((branch) => ({ value: branch.id, label: branch.name })),
                  { value: "", label: "Every branch" },
                ],
                onChange: (branchId) => update({ branchId }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(booking) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 font-medium">
                <span className="font-mono">{booking.number}</span> · {booking.name}
              </span>
              <AdBookingStatusBadge booking={booking} />
            </div>
            <span className="text-sm text-muted-foreground">
              {booking.supplier.name} · {AD_PLACEMENT_LABELS[booking.placement]}
            </span>
            <span className="text-sm text-muted-foreground">
              {periodText(booking)} · {branchesText(booking)}
            </span>
            <span className="text-sm text-muted-foreground">{priceText(booking)}</span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Megaphone}
            title={screen.filtered ? "No bookings match" : "No ad bookings yet"}
            description={
              screen.filtered
                ? "Try another status, placement or branch, or clear the search."
                : "Book a supplier's pictures on the screens, or their products as sponsored in the shop and app."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
    </>
  );
}
