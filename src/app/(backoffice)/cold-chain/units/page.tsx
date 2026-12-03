import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ColdUnitsList } from "@/features/cold-chain/screens";

export const metadata: Metadata = { title: "Cold units" };

export default function Page() {
  return (
    <RequirePermission anyOf={["cold_chain.view"]}>
      <ColdUnitsList />
    </RequirePermission>
  );
}
