import type { Metadata } from "next";
import { PortalProductProposals } from "@/features/supplier-proposals/portal";
import { PortalAllowed } from "@/features/supplier-portal/shell";

export const metadata: Metadata = { title: "New products" };

export default function Page() {
  return (
    <PortalAllowed permission="supplier_portal.respond">
      <PortalProductProposals />
    </PortalAllowed>
  );
}
