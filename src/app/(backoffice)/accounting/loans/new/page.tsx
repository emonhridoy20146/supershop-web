import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LoanForm } from "@/features/finance/loans";

export const metadata: Metadata = { title: "New loan" };

export default function Page() {
  return (
    <RequirePermission anyOf={["loan.manage"]}>
      <LoanForm />
    </RequirePermission>
  );
}
