import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SuppliersList } from "@/features/suppliers/suppliers-list";

export const metadata: Metadata = { title: "Suppliers" };

export default function Page() {
  return (
    <RequirePermission anyOf={["supplier.view"]}>
      <SuppliersList />
    </RequirePermission>
  );
}
