import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { InvestorChargePage } from "@/features/investors/charges";

export const metadata: Metadata = { title: "Charge to an investor" };

export default async function Page({ params }: PageProps<"/franchise/charges/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["investor.view"]}>
      <InvestorChargePage id={id} />
    </RequirePermission>
  );
}
