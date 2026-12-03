import type { Metadata } from "next";
import { PortalCostProposals } from "@/features/supplier-proposals/portal";
import { PortalAllowed } from "@/features/supplier-portal/shell";

export const metadata: Metadata = { title: "Cost changes" };

export default function Page() {
  return (
    <PortalAllowed permission="supplier_portal.respond">
      <PortalCostProposals />
    </PortalAllowed>
  );
}
