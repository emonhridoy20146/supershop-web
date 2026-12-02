import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DepreciationRuns } from "@/features/finance/assets";

export const metadata: Metadata = { title: "Depreciation runs" };

export default function Page() {
  return (
    <RequirePermission anyOf={["asset.view"]}>
      <DepreciationRuns />
    </RequirePermission>
  );
}
