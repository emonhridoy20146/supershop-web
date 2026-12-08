import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { InvestorSettlementsList } from "@/features/investors/settlements";

export const metadata: Metadata = { title: "Investor settlements" };

export default function Page() {
  return (
    <RequirePermission anyOf={["investor.view"]}>
      <InvestorSettlementsList />
    </RequirePermission>
  );
}
