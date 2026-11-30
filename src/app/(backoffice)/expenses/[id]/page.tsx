import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ExpensePage } from "@/features/expenses/expenses";

export const metadata: Metadata = { title: "Expense" };

export default async function Page({ params }: PageProps<"/expenses/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["expense.view"]}>
      <ExpensePage id={id} />
    </RequirePermission>
  );
}
