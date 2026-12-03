import type { Metadata } from "next";
import { PortalProductProposalNew } from "@/features/supplier-proposals/portal";
import { PortalAllowed } from "@/features/supplier-portal/shell";

export const metadata: Metadata = { title: "Propose a product" };

export default function Page() {
  return (
    <PortalAllowed permission="supplier_portal.respond">
      <PortalProductProposalNew />
    </PortalAllowed>
  );
}
