import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SupplierPaymentPage } from "@/features/purchasing/supplier-payments";

export const metadata: Metadata = { title: "Supplier payment" };

export default async function Page({ params }: PageProps<"/purchasing/payments/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["supplier_payment.view"]}>
      <SupplierPaymentPage id={id} />
    </RequirePermission>
  );
}
