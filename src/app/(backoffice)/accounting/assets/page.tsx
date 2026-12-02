import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { AssetsList } from "@/features/finance/assets";

export const metadata: Metadata = { title: "Fixed assets" };

export default function Page() {
  return (
    <RequirePermission anyOf={["asset.view"]}>
      <AssetsList />
    </RequirePermission>
  );
}
