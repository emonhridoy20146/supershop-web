import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CreditAccountsList } from "@/features/credit/credit";

export const metadata: Metadata = { title: "Credit" };

export default function Page() {
  return (
    <RequirePermission anyOf={["credit.view"]}>
      <CreditAccountsList />
    </RequirePermission>
  );
}
