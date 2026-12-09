import type { Metadata } from "next";
import { EditAdBookingPage } from "@/features/ad-bookings/booking-edit";
import { RequirePermission } from "@/features/auth/require-permission";

export const metadata: Metadata = { title: "Change ad booking" };

export default async function Page({ params }: PageProps<"/marketing/ad-bookings/[id]/edit">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["ad_booking.manage"]}>
      <EditAdBookingPage id={id} />
    </RequirePermission>
  );
}
