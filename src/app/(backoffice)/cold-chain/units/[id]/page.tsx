import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ColdUnitPage } from "@/features/cold-chain/screens";

export const metadata: Metadata = { title: "Cold unit" };

export default async function Page({ params }: PageProps<"/cold-chain/units/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["cold_chain.view"]}>
      <ColdUnitPage id={id} />
    </RequirePermission>
  );
}
