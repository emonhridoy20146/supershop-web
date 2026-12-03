import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { EmployeeEditPage } from "@/features/hr/employees";

export const metadata: Metadata = { title: "Edit employee" };

export default async function Page({ params }: PageProps<"/hr/employees/[id]/edit">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["employee.manage"]}>
      <EmployeeEditPage id={id} />
    </RequirePermission>
  );
}
