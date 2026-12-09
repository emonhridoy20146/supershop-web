"use client";

import type { AdBookingDto } from "@supershop/shared";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { useAdBooking } from "./api";
import { AD_BOOKINGS } from "./model";

/** Loads one booking, with the page's header while it loads or fails. */
export function BookingLoading({
  id,
  children,
}: {
  id: string;
  children: (booking: AdBookingDto) => ReactNode;
}) {
  const query = useAdBooking(id);
  if (!query.data)
    return (
      <>
        <PageHeader
          title="Ad booking"
          breadcrumbs={[{ label: "Ad bookings", href: AD_BOOKINGS }]}
        />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <>{children(query.data)}</>;
}
