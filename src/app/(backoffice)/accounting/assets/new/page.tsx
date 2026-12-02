import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { AssetForm } from "@/features/finance/assets";

export const metadata: Metadata = { title: "New fixed asset" };

export default function Page() {
  return (
    <RequirePermission anyOf={["asset.manage"]}>
      <AssetForm />
    </RequirePermission>
  );
}
