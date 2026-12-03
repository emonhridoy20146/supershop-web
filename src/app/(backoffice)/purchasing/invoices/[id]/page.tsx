import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SupplierInvoicePage } from "@/features/supplier-bills/staff";

export const metadata: Metadata = { title: "Supplier invoice" };

export default async function Page({ params }: PageProps<"/purchasing/invoices/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["grn.view"]}>
      <SupplierInvoicePage id={id} />
    </RequirePermission>
  );
}
