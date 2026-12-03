import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LeasePage } from "@/features/finance/leases";

export const metadata: Metadata = { title: "Lease" };

export default async function Page({ params }: PageProps<"/accounting/leases/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["asset.view"]}>
      <LeasePage id={id} />
    </RequirePermission>
  );
}
