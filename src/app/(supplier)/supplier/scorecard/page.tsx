import type { Metadata } from "next";
import { PortalScorecard } from "@/features/supplier-portal/insights";
import { PortalAllowed } from "@/features/supplier-portal/shell";

export const metadata: Metadata = { title: "Your scorecard" };

export default function Page() {
  return (
    <PortalAllowed permission="supplier_portal.insights">
      <PortalScorecard />
    </PortalAllowed>
  );
}
