import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ComplianceRequestPage } from "@/features/supplier-compliance/staff";

export const metadata: Metadata = { title: "Compliance update" };

export default async function Page({ params }: PageProps<"/purchasing/compliance-updates/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["supplier.view"]}>
      <ComplianceRequestPage id={id} />
    </RequirePermission>
  );
}
