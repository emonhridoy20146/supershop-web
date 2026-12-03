import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { WithholdingRulesScreen } from "@/features/finance/withholding";

export const metadata: Metadata = { title: "Withholding rules" };

export default function Page() {
  return (
    <RequirePermission anyOf={["withholding.view"]}>
      <WithholdingRulesScreen />
    </RequirePermission>
  );
}
