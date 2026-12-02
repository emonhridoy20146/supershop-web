import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RequisitionPage } from "@/features/procurement/requisitions";

export const metadata: Metadata = { title: "Requisition" };

export default async function Page({ params }: PageProps<"/purchasing/requisitions/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["requisition.create", "requisition.approve"]}>
      <RequisitionPage id={id} />
    </RequirePermission>
  );
}
