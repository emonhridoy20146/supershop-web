import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { NewSettlement } from "@/features/online-payments/settlements";

export const metadata: Metadata = { title: "New gateway settlement" };

export default function Page() {
  return (
    <RequirePermission anyOf={["payment_gateway.reconcile"]}>
      <NewSettlement />
    </RequirePermission>
  );
}
