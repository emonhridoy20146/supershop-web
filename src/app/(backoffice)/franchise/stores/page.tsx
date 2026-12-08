import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { InvestorStoresList } from "@/features/investors/stores";

export const metadata: Metadata = { title: "Store agreements" };

export default function Page() {
  return (
    <RequirePermission anyOf={["investor.view"]}>
      <InvestorStoresList />
    </RequirePermission>
  );
}
