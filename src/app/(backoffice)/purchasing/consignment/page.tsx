import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ConsignmentScreen } from "@/features/procurement/consignment";

export const metadata: Metadata = { title: "Consignment" };

export default function Page() {
  return (
    <RequirePermission anyOf={["consignment.manage"]}>
      <ConsignmentScreen />
    </RequirePermission>
  );
}
