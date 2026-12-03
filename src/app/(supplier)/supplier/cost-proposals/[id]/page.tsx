import type { Metadata } from "next";
import { PortalCostProposalPage } from "@/features/supplier-proposals/portal";
import { PortalAllowed } from "@/features/supplier-portal/shell";

export const metadata: Metadata = { title: "Cost list" };

export default async function Page({ params }: PageProps<"/supplier/cost-proposals/[id]">) {
  const { id } = await params;
  return (
    <PortalAllowed permission="supplier_portal.respond">
      <PortalCostProposalPage id={id} />
    </PortalAllowed>
  );
}
