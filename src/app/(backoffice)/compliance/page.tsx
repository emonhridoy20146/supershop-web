import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ComplianceOverview } from "@/features/compliance/registers";

export const metadata: Metadata = { title: "Compliance" };

export default function Page() {
  return (
    <RequirePermission anyOf={["compliance.view"]}>
      <ComplianceOverview />
    </RequirePermission>
  );
}
