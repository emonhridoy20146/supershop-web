import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { BankStatementPage } from "@/features/finance/bank-statements";

export const metadata: Metadata = { title: "Bank statement" };

export default async function Page({ params }: PageProps<"/cash/bank-statements/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["bank_rec.manage"]}>
      <BankStatementPage id={id} />
    </RequirePermission>
  );
}
