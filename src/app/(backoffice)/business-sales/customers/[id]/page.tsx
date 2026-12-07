import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CompanyPage } from "@/features/business-sales/company-page";

export const metadata: Metadata = { title: "Company" };

export default async function Page({ params }: PageProps<"/business-sales/customers/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["business_customer.view"]}>
      <CompanyPage id={id} />
    </RequirePermission>
  );
}
