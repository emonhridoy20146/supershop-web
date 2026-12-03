import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { AdvancesList } from "@/features/hr/settlements";

export const metadata: Metadata = { title: "Salary advances" };

export default function Page() {
  return (
    <RequirePermission anyOf={["payroll.view"]}>
      <AdvancesList />
    </RequirePermission>
  );
}
