import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DeviationsList } from "@/features/cold-chain/screens";

export const metadata: Metadata = { title: "Deviations" };

export default function Page() {
  return (
    <RequirePermission anyOf={["cold_chain.view"]}>
      <DeviationsList />
    </RequirePermission>
  );
}
