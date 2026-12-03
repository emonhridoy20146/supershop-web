import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DesignationsScreen } from "@/features/hr/masters";

export const metadata: Metadata = { title: "Designations" };

export default function Page() {
  return (
    <RequirePermission anyOf={["employee.view"]}>
      <DesignationsScreen />
    </RequirePermission>
  );
}
