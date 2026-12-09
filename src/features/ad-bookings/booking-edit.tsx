"use client";

import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Alert } from "@/components/ui/alert";
import { AdBookingForm } from "./booking-form";
import { BookingLoading } from "./booking-loading";
import { AD_BOOKINGS, adBookingHref } from "./model";

/**
 * ADS-01 (D-224): a new ad booking and changing a draft. Apart from the booking page, so these
 * routes do not load its proof of play and bills (05 §11).
 */

const CRUMB = { label: "Ad bookings", href: AD_BOOKINGS };

export function NewAdBookingPage() {
  return (
    <>
      <PageHeader title="New ad booking" breadcrumbs={[CRUMB, { label: "New booking" }]} />
      <AdBookingForm />
    </>
  );
}

export function EditAdBookingPage({ id }: { id: string }) {
  return (
    <BookingLoading id={id}>
      {(booking) => (
        <>
          <PageHeader
            title={`Change ${booking.number}`}
            breadcrumbs={[
              CRUMB,
              { label: booking.number, href: adBookingHref(booking.id) },
              { label: "Change" },
            ]}
          />
          {booking.status === "draft" ? (
            <AdBookingForm key={booking.updatedAt} booking={booking} />
          ) : (
            <Alert tone="info" title="Only a draft can change">
              This booking is {booking.status === "confirmed" ? "booked" : "cancelled"}.{" "}
              <Link href={adBookingHref(booking.id)} className="font-medium underline">
                Open it
              </Link>
            </Alert>
          )}
        </>
      )}
    </BookingLoading>
  );
}
