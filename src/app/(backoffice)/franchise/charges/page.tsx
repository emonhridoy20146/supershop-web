import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { InvestorChargesList } from "@/features/investors/charges";

export const metadata: Metadata = { title: "Charges to investors" };

export default function Page() {
  return (
    <RequirePermission anyOf={["investor.view"]}>
      <InvestorChargesList />
    </RequirePermission>
  );
}
