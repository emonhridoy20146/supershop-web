import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ColdChainOverview } from "@/features/cold-chain/screens";

export const metadata: Metadata = { title: "Cold chain" };

export default function Page() {
  return (
    <RequirePermission anyOf={["cold_chain.view"]}>
      <ColdChainOverview />
    </RequirePermission>
  );
}
