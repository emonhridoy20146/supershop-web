import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SupplierInvoicesList } from "@/features/supplier-bills/staff";

export const metadata: Metadata = { title: "Supplier invoices" };

export default function Page() {
  return (
    <RequirePermission anyOf={["grn.view"]}>
      <SupplierInvoicesList />
    </RequirePermission>
  );
}
