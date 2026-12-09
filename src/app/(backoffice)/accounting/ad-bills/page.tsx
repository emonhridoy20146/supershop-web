import type { Metadata } from "next";
import { AdBills } from "@/features/ad-bookings/bills";
import { RequirePermission } from "@/features/auth/require-permission";

export const metadata: Metadata = { title: "Ad bills" };

export default function Page() {
  return (
    <RequirePermission anyOf={["ad_booking.view"]}>
      <AdBills />
    </RequirePermission>
  );
}
