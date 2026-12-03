import type { Metadata } from "next";
import { PortalCompliance } from "@/features/supplier-compliance/portal";
import { PortalAllowed } from "@/features/supplier-portal/shell";

export const metadata: Metadata = { title: "Compliance" };

export default function Page() {
  return (
    <PortalAllowed permission="supplier_portal.documents">
      <PortalCompliance />
    </PortalAllowed>
  );
}
