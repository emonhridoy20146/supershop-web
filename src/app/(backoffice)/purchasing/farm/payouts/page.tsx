import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { FarmPayoutsList } from "@/features/farm/payouts";

export const metadata: Metadata = { title: "Farm payouts" };

export default function Page() {
  return (
    <RequirePermission anyOf={["farm.payout"]}>
      <FarmPayoutsList />
    </RequirePermission>
  );
}
