import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SupplierNew } from "@/features/suppliers/supplier-form";

export const metadata: Metadata = { title: "Add supplier" };

export default function Page() {
  return (
    <RequirePermission anyOf={["supplier.manage"]}>
      <SupplierNew />
    </RequirePermission>
  );
}
