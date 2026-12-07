import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CompanyEdit } from "@/features/business-sales/company-form";

export const metadata: Metadata = { title: "Edit company" };

export default async function Page({ params }: PageProps<"/business-sales/customers/[id]/edit">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["business_customer.manage"]}>
      <CompanyEdit id={id} />
    </RequirePermission>
  );
}
