import type { Metadata } from "next";
import { AdBookings } from "@/features/ad-bookings/bookings";
import { RequirePermission } from "@/features/auth/require-permission";

export const metadata: Metadata = { title: "Ad bookings" };

export default function Page() {
  return (
    <RequirePermission anyOf={["ad_booking.view"]}>
      <AdBookings />
    </RequirePermission>
  );
}
