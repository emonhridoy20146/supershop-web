import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { AdvanceTaxScreen } from "@/features/finance/tax-compliance";

export const metadata: Metadata = { title: "Advance tax" };

export default function Page() {
  return (
    <RequirePermission anyOf={["withholding.view"]}>
      <AdvanceTaxScreen />
    </RequirePermission>
  );
}
