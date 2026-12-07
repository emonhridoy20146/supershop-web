import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { TiersScreen } from "@/features/customers/tiers";

export const metadata: Metadata = { title: "Membership tiers" };

export default function Page() {
  return (
    <RequirePermission anyOf={["customer.view"]}>
      <TiersScreen />
    </RequirePermission>
  );
}
