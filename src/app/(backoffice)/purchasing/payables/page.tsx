import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PayablesAgeing } from "@/features/purchasing/payables";

export const metadata: Metadata = { title: "Payables ageing" };

export default function Page() {
  return (
    <RequirePermission anyOf={["supplier_payment.view"]}>
      <PayablesAgeing />
    </RequirePermission>
  );
}
