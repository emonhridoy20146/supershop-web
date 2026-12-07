import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CourierBookingsList } from "@/features/couriers/bookings";

export const metadata: Metadata = { title: "Courier bookings" };

/** INT-03, ONL-18 (task 7.19 on 7.9): parcels sent with couriers. */
export default function Page() {
  return (
    <RequirePermission anyOf={["courier.view"]}>
      <CourierBookingsList />
    </RequirePermission>
  );
}
