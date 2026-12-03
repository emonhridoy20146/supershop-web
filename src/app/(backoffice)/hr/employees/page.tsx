import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { EmployeesList } from "@/features/hr/employees";

export const metadata: Metadata = { title: "Employees" };

export default function Page() {
  return (
    <RequirePermission anyOf={["employee.view"]}>
      <EmployeesList />
    </RequirePermission>
  );
}
