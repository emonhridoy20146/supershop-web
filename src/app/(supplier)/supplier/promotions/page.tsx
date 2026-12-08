import type { Metadata } from "next";
import { PortalPromotionResults } from "@/features/supplier-portal/insights";
import { PortalAllowed } from "@/features/supplier-portal/shell";

export const metadata: Metadata = { title: "Promotions you fund" };

export default function Page() {
  return (
    <PortalAllowed permission="supplier_portal.insights">
      <PortalPromotionResults />
    </PortalAllowed>
  );
}
