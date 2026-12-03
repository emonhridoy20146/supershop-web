import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { WithholdingsList } from "@/features/finance/withholding";

export const metadata: Metadata = { title: "Withholding at source" };

export default function Page() {
  return (
    <RequirePermission anyOf={["withholding.view"]}>
      <WithholdingsList />
    </RequirePermission>
  );
}
