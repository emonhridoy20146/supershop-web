import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SupplierPage } from "@/features/suppliers/supplier-page";

export const metadata: Metadata = { title: "Supplier" };

export default async function Page({ params }: PageProps<"/suppliers/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["supplier.view"]}>
      <SupplierPage id={id} />
    </RequirePermission>
  );
}
