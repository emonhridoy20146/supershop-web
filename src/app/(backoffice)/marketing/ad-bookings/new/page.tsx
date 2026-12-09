import type { Metadata } from "next";
import { NewAdBookingPage } from "@/features/ad-bookings/booking-edit";
import { RequirePermission } from "@/features/auth/require-permission";

export const metadata: Metadata = { title: "New ad booking" };

export default function Page() {
  return (
    <RequirePermission anyOf={["ad_booking.manage"]}>
      <NewAdBookingPage />
    </RequirePermission>
  );
}
