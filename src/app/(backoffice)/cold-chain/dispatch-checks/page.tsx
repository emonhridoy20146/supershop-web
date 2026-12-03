import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DispatchChecksList } from "@/features/cold-chain/screens";

export const metadata: Metadata = { title: "Cool-box checks" };

export default function Page() {
  return (
    <RequirePermission anyOf={["cold_chain.view"]}>
      <DispatchChecksList />
    </RequirePermission>
  );
}
