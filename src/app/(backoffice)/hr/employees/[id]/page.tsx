import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { EmployeePage } from "@/features/hr/employees";

export const metadata: Metadata = { title: "Employee" };

export default async function Page({ params }: PageProps<"/hr/employees/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["employee.view"]}>
      <EmployeePage id={id} />
    </RequirePermission>
  );
}
