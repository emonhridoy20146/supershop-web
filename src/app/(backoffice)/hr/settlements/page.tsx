import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SettlementsList } from "@/features/hr/settlements";

export const metadata: Metadata = { title: "Final settlements" };

export default function Page() {
  return (
    <RequirePermission anyOf={["payroll.view"]}>
      <SettlementsList />
    </RequirePermission>
  );
}
