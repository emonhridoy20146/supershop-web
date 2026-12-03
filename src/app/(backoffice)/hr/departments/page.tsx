import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DepartmentsScreen } from "@/features/hr/masters";

export const metadata: Metadata = { title: "Departments" };

export default function Page() {
  return (
    <RequirePermission anyOf={["employee.view"]}>
      <DepartmentsScreen />
    </RequirePermission>
  );
}
