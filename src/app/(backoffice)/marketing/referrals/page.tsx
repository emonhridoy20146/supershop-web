import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ReferralsList } from "@/features/marketing/referrals";

export const metadata: Metadata = { title: "Referrals" };

export default function Page() {
  return (
    <RequirePermission anyOf={["referral.manage"]}>
      <ReferralsList />
    </RequirePermission>
  );
}
