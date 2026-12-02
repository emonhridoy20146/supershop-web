import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RequisitionsList } from "@/features/procurement/requisitions";

export const metadata: Metadata = { title: "Requisitions" };

export default function Page() {
  return (
    <RequirePermission anyOf={["requisition.create", "requisition.approve"]}>
      <RequisitionsList />
    </RequirePermission>
  );
}
