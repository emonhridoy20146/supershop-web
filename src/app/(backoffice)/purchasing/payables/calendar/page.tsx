import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PaymentCalendar } from "@/features/purchasing/payables";

export const metadata: Metadata = { title: "Payment calendar" };

export default function Page() {
  return (
    <RequirePermission anyOf={["supplier_payment.view"]}>
      <PaymentCalendar />
    </RequirePermission>
  );
}
