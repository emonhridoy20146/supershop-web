import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PaymentBatchesList } from "@/features/purchasing/payment-batches";

export const metadata: Metadata = { title: "Payment batches" };

export default function Page() {
  return (
    <RequirePermission anyOf={["supplier_payment.view"]}>
      <PaymentBatchesList />
    </RequirePermission>
  );
}
