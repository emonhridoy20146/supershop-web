import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CommissionSchemes } from "@/features/hr/commissions";

export const metadata: Metadata = { title: "Commission schemes" };

export default function Page() {
  return (
    <RequirePermission anyOf={["commission.view"]}>
      <CommissionSchemes />
    </RequirePermission>
  );
}
