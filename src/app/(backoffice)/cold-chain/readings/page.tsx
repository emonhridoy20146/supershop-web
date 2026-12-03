import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ReadingsList } from "@/features/cold-chain/screens";

export const metadata: Metadata = { title: "Temperature readings" };

export default function Page() {
  return (
    <RequirePermission anyOf={["cold_chain.view"]}>
      <ReadingsList />
    </RequirePermission>
  );
}
