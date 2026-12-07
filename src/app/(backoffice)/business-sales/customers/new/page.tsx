import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CompanyNew } from "@/features/business-sales/company-form";

export const metadata: Metadata = { title: "Add company" };

export default function Page() {
  return (
    <RequirePermission anyOf={["business_customer.manage"]}>
      <CompanyNew />
    </RequirePermission>
  );
}
