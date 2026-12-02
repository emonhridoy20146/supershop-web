import type { Metadata } from "next";
import { PortalDeliveries } from "@/features/supplier-portal/collaboration";

export const metadata: Metadata = { title: "Shipping notices" };

export default function Page() {
  return <PortalDeliveries />;
}
