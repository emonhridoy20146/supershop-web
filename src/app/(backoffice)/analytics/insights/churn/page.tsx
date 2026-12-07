import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { Churn } from "@/features/analytics/insights";

export const metadata: Metadata = { title: "Customers at risk" };

/** Customer names and phones: needs the customer list as well as analytics. */
export default function Page() {
  return (
    <RequirePermission anyOf={["analytics.view"]}>
      <RequirePermission anyOf={["customer.view"]}>
        <Churn />
      </RequirePermission>
    </RequirePermission>
  );
}
