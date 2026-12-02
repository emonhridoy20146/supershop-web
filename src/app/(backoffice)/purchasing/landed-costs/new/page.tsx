import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LandedCostForm } from "@/features/finance/landed-costs";

export const metadata: Metadata = { title: "New landed cost" };

export default async function Page({ searchParams }: PageProps<"/purchasing/landed-costs/new">) {
  const { receipt } = await searchParams;
  return (
    <RequirePermission anyOf={["landed_cost.manage"]}>
      <LandedCostForm receiptId={typeof receipt === "string" && receipt ? receipt : null} />
    </RequirePermission>
  );
}
