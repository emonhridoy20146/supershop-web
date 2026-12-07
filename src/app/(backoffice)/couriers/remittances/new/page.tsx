import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { NewRemittance } from "@/features/couriers/remittances";

export const metadata: Metadata = { title: "New courier remittance" };

export default function Page() {
  return (
    <RequirePermission anyOf={["payment_gateway.reconcile"]}>
      <NewRemittance />
    </RequirePermission>
  );
}
