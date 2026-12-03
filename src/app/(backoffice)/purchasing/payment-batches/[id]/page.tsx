import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PaymentBatchPage } from "@/features/purchasing/payment-batches";

export const metadata: Metadata = { title: "Payment batch" };

export default async function Page({ params }: PageProps<"/purchasing/payment-batches/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["supplier_payment.view"]}>
      <PaymentBatchPage id={id} />
    </RequirePermission>
  );
}
