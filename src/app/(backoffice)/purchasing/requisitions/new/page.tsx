import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RequisitionForm } from "@/features/procurement/requisitions";

export const metadata: Metadata = { title: "New requisition" };

export default function Page() {
  return (
    <RequirePermission anyOf={["requisition.create"]}>
      <RequisitionForm requisition={null} />
    </RequirePermission>
  );
}
