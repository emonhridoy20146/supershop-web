import type { Metadata } from "next";
import { PortalProductProposalPage } from "@/features/supplier-proposals/portal";
import { PortalAllowed } from "@/features/supplier-portal/shell";

export const metadata: Metadata = { title: "Product proposal" };

export default async function Page({ params }: PageProps<"/supplier/product-proposals/[id]">) {
  const { id } = await params;
  return (
    <PortalAllowed permission="supplier_portal.respond">
      <PortalProductProposalPage id={id} />
    </PortalAllowed>
  );
}
