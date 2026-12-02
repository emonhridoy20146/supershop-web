import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LandedCostPage } from "@/features/finance/landed-costs";

export const metadata: Metadata = { title: "Landed cost" };

export default async function Page({ params }: PageProps<"/purchasing/landed-costs/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["landed_cost.manage"]}>
      <LandedCostPage id={id} />
    </RequirePermission>
  );
}
