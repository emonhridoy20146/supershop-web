import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { FarmCollectionsList } from "@/features/farm/collections";

export const metadata: Metadata = { title: "Farm collections" };

export default function Page() {
  return (
    <RequirePermission anyOf={["farm.collect", "farm.payout"]}>
      <FarmCollectionsList />
    </RequirePermission>
  );
}
