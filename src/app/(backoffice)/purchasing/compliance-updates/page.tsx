import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ComplianceRequestsList } from "@/features/supplier-compliance/staff";

export const metadata: Metadata = { title: "Compliance updates" };

export default function Page() {
  return (
    <RequirePermission anyOf={["supplier.view"]}>
      <ComplianceRequestsList />
    </RequirePermission>
  );
}
