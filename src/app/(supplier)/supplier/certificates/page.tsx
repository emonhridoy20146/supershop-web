import type { Metadata } from "next";
import { PortalCertificates } from "@/features/supplier-compliance/portal";
import { PortalAllowed } from "@/features/supplier-portal/shell";

export const metadata: Metadata = { title: "Tax certificates" };

export default function Page() {
  return (
    <PortalAllowed permission="supplier_portal.finance">
      <PortalCertificates />
    </PortalAllowed>
  );
}
