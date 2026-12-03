import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { FarmPayoutPage } from "@/features/farm/payouts";

export const metadata: Metadata = { title: "Farm payout" };

export default async function Page({ params }: PageProps<"/purchasing/farm/payouts/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["farm.payout"]}>
      <FarmPayoutPage id={id} />
    </RequirePermission>
  );
}
