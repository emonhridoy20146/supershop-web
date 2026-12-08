import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { InvestorSettlementPage } from "@/features/investors/settlements";

export const metadata: Metadata = { title: "Investor settlement" };

export default async function Page({ params }: PageProps<"/franchise/settlements/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["investor.view"]}>
      <InvestorSettlementPage id={id} />
    </RequirePermission>
  );
}
