import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DepreciationRunPage } from "@/features/finance/assets";

export const metadata: Metadata = { title: "Depreciation run" };

export default async function Page({ params }: PageProps<"/accounting/assets/depreciation/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["asset.view"]}>
      <DepreciationRunPage id={id} />
    </RequirePermission>
  );
}
