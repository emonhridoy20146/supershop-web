import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SupplierPaymentsList } from "@/features/purchasing/supplier-payments";

export const metadata: Metadata = { title: "Supplier payments" };

export default function Page() {
  return (
    <RequirePermission anyOf={["supplier_payment.view"]}>
      <SupplierPaymentsList />
    </RequirePermission>
  );
}
