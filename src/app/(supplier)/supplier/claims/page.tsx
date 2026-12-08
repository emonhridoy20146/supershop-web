import type { Metadata } from "next";
import { PortalFunderClaims } from "@/features/supplier-portal/insights";
import { PortalAllowed } from "@/features/supplier-portal/shell";

export const metadata: Metadata = { title: "Promotion claims" };

export default function Page() {
  return (
    <PortalAllowed permission="supplier_portal.finance">
      <PortalFunderClaims />
    </PortalAllowed>
  );
}
