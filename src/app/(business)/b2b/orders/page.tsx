import type { Metadata } from "next";
import { PortalOrders } from "@/features/business-portal/documents";

export const metadata: Metadata = { title: "Orders" };

export default function Page() {
  return <PortalOrders />;
}
