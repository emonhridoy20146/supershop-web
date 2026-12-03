import type { Metadata } from "next";
import { PortalCostProposalNew } from "@/features/supplier-proposals/portal";
import { PortalAllowed } from "@/features/supplier-portal/shell";

export const metadata: Metadata = { title: "Propose new costs" };

export default function Page() {
  return (
    <PortalAllowed permission="supplier_portal.respond">
      <PortalCostProposalNew />
    </PortalAllowed>
  );
}
