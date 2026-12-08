import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { InvestorStorePnl } from "@/features/investors/stores";

export const metadata: Metadata = { title: "Investor store profit and loss" };

export default async function Page({ params }: PageProps<"/franchise/stores/[id]/pnl">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["investor.view"]}>
      <InvestorStorePnl id={id} />
    </RequirePermission>
  );
}
