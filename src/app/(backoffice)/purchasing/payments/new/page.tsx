import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SupplierPaymentNew } from "@/features/purchasing/payment-form";

export const metadata: Metadata = { title: "Pay a supplier" };

export default async function Page({ searchParams }: PageProps<"/purchasing/payments/new">) {
  const { supplier } = await searchParams;
  return (
    <RequirePermission anyOf={["supplier_payment.create"]}>
      <SupplierPaymentNew supplierId={typeof supplier === "string" ? supplier : null} />
    </RequirePermission>
  );
}
