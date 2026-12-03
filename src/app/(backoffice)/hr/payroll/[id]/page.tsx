import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PayrollRunPage } from "@/features/hr/payroll";

export const metadata: Metadata = { title: "Payroll run" };

export default async function Page({ params }: PageProps<"/hr/payroll/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["payroll.view"]}>
      <PayrollRunPage id={id} />
    </RequirePermission>
  );
}
