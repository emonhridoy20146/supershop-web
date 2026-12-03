import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PaymentBatchNew } from "@/features/purchasing/payment-batches";

export const metadata: Metadata = { title: "New payment batch" };

export default function Page() {
  return (
    <RequirePermission anyOf={["payment_batch.manage"]}>
      <PaymentBatchNew />
    </RequirePermission>
  );
}
