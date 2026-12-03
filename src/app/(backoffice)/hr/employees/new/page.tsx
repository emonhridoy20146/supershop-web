import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { EmployeeForm } from "@/features/hr/employee-form";
import { EmployeeNewPage } from "@/features/hr/employees";

export const metadata: Metadata = { title: "New employee" };

export default function Page() {
  return (
    <RequirePermission anyOf={["employee.manage"]}>
      <EmployeeNewPage>
        <EmployeeForm />
      </EmployeeNewPage>
    </RequirePermission>
  );
}
