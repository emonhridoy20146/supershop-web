import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { WithholdingReturnScreen } from "@/features/finance/tax-compliance";

export const metadata: Metadata = { title: "Quarterly withholding return" };

export default function Page() {
  return (
    <RequirePermission anyOf={["withholding.view"]}>
      <WithholdingReturnScreen />
    </RequirePermission>
  );
}
