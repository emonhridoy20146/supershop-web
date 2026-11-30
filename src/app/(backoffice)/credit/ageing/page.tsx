import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CreditAgeing } from "@/features/credit/reports";

export const metadata: Metadata = { title: "Credit ageing" };

export default function Page() {
  return (
    <RequirePermission anyOf={["credit.view"]}>
      <CreditAgeing />
    </RequirePermission>
  );
}
