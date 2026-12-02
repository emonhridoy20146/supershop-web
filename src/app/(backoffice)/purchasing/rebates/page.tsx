import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RebatesScreen } from "@/features/procurement/rebates";

export const metadata: Metadata = { title: "Rebates and fees" };

export default function Page() {
  return (
    <RequirePermission anyOf={["rebate.view"]}>
      <RebatesScreen />
    </RequirePermission>
  );
}
