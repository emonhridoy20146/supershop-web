import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CreditOverdue } from "@/features/credit/reports";

export const metadata: Metadata = { title: "Overdue bills" };

export default function Page() {
  return (
    <RequirePermission anyOf={["credit.view"]}>
      <CreditOverdue />
    </RequirePermission>
  );
}
