import type { Metadata } from "next";
import { AdBookingPage } from "@/features/ad-bookings/booking-page";
import { RequirePermission } from "@/features/auth/require-permission";

export const metadata: Metadata = { title: "Ad booking" };

export default async function Page({ params }: PageProps<"/marketing/ad-bookings/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["ad_booking.view"]}>
      <AdBookingPage id={id} />
    </RequirePermission>
  );
}
