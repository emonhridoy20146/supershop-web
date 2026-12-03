import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { FarmPayoutNew } from "@/features/farm/payouts";

export const metadata: Metadata = { title: "Pay farmers" };

export default function Page() {
  return (
    <RequirePermission anyOf={["farm.payout"]}>
      <FarmPayoutNew />
    </RequirePermission>
  );
}
