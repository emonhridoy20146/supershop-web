import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RequisitionEdit } from "@/features/procurement/requisitions";

export const metadata: Metadata = { title: "Change requisition" };

export default async function Page({ params }: PageProps<"/purchasing/requisitions/[id]/edit">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["requisition.create"]}>
      <RequisitionEdit id={id} />
    </RequirePermission>
  );
}
