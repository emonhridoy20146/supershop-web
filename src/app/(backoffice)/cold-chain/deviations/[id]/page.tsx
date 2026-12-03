import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DeviationPage } from "@/features/cold-chain/screens";

export const metadata: Metadata = { title: "Deviation" };

export default async function Page({ params }: PageProps<"/cold-chain/deviations/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["cold_chain.view"]}>
      <DeviationPage id={id} />
    </RequirePermission>
  );
}
