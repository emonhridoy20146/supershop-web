import type { Metadata } from "next";
import { PortalFunderClaim } from "@/features/supplier-portal/insights";
import { PortalAllowed } from "@/features/supplier-portal/shell";

export const metadata: Metadata = { title: "Promotion claim" };

export default async function Page({ params }: PageProps<"/supplier/claims/[id]">) {
  const { id } = await params;
  return (
    <PortalAllowed permission="supplier_portal.finance">
      <PortalFunderClaim id={id} />
    </PortalAllowed>
  );
}
