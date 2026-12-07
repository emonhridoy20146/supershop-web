import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CompaniesList } from "@/features/business-sales/companies";

export const metadata: Metadata = { title: "Companies" };

export default function Page() {
  return (
    <RequirePermission anyOf={["business_customer.view"]}>
      <CompaniesList />
    </RequirePermission>
  );
}
