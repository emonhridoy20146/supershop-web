import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { InvestorsList } from "@/features/investors/investors";

export const metadata: Metadata = { title: "Investors" };

export default function Page() {
  return (
    <RequirePermission anyOf={["investor.view"]}>
      <InvestorsList />
    </RequirePermission>
  );
}
