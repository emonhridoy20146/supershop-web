import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LoanPage } from "@/features/finance/loans";

export const metadata: Metadata = { title: "Loan" };

export default async function Page({ params }: PageProps<"/accounting/loans/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["loan.view"]}>
      <LoanPage id={id} />
    </RequirePermission>
  );
}
