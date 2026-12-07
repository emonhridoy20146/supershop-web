import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CommissionEarnings } from "@/features/hr/commissions";

export const metadata: Metadata = { title: "Commission earnings" };

export default function Page() {
  return (
    <RequirePermission anyOf={["commission.view"]}>
      <CommissionEarnings />
    </RequirePermission>
  );
}
