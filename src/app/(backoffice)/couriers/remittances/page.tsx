import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RemittancesList } from "@/features/couriers/remittances";

export const metadata: Metadata = { title: "Courier remittances" };

/** INT-03 (task 7.19 on 7.9): the couriers' cash-on-delivery payouts. */
export default function Page() {
  return (
    <RequirePermission anyOf={["payment_gateway.reconcile"]}>
      <RemittancesList />
    </RequirePermission>
  );
}
