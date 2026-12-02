import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SettlementPage } from "@/features/procurement/consignment";

export const metadata: Metadata = { title: "Consignment settlement" };

export default async function Page({
  params,
}: PageProps<"/purchasing/consignment/settlements/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["consignment.manage"]}>
      <SettlementPage id={id} />
    </RequirePermission>
  );
}
