import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LoyaltyLiabilityReport } from "@/features/finance/loyalty-liability";

export const metadata: Metadata = { title: "Loyalty points liability" };

/** FIN-15 (D-205): the IFRS 15 loyalty points liability, measured each day. */
export default function Page() {
  return (
    <RequirePermission anyOf={["report.accounting"]}>
      <LoyaltyLiabilityReport />
    </RequirePermission>
  );
}
