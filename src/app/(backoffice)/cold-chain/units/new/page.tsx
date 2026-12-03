import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ColdUnitNew } from "@/features/cold-chain/screens";

export const metadata: Metadata = { title: "Add a cold unit" };

export default function Page() {
  return (
    <RequirePermission anyOf={["cold_chain.manage"]}>
      <ColdUnitNew />
    </RequirePermission>
  );
}
