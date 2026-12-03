import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SupplierBillsScreen } from "@/features/supplier-bills/staff";

export const metadata: Metadata = { title: "Bills and matching" };

export default function Page() {
  return (
    <RequirePermission anyOf={["supplier_payment.view"]}>
      <SupplierBillsScreen />
    </RequirePermission>
  );
}
