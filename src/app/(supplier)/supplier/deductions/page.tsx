import type { Metadata } from "next";
import { PortalDeductions } from "@/features/supplier-compliance/portal";
import { PortalAllowed } from "@/features/supplier-portal/shell";

export const metadata: Metadata = { title: "Deductions and charges" };

export default function Page() {
  return (
    <PortalAllowed permission="supplier_portal.finance">
      <PortalDeductions />
    </PortalAllowed>
  );
}
