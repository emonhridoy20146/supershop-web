import type { Metadata } from "next";
import { PortalOrders } from "@/features/supplier-portal/pages";

export const metadata: Metadata = { title: "Purchase orders" };

export default function Page() {
  return <PortalOrders />;
}
