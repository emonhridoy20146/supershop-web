import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { AssetPage } from "@/features/finance/assets";

export const metadata: Metadata = { title: "Fixed asset" };

export default async function Page({ params }: PageProps<"/accounting/assets/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["asset.view"]}>
      <AssetPage id={id} />
    </RequirePermission>
  );
}
