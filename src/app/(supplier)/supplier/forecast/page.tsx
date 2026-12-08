import type { Metadata } from "next";
import { PortalForecast } from "@/features/supplier-portal/insights";
import { PortalAllowed } from "@/features/supplier-portal/shell";

export const metadata: Metadata = { title: "Forecast and order plan" };

export default function Page() {
  return (
    <PortalAllowed permission="supplier_portal.insights">
      <PortalForecast />
    </PortalAllowed>
  );
}
