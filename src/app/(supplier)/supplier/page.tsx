import type { Metadata } from "next";
import { PortalDashboard } from "@/features/supplier-portal/pages";

export const metadata: Metadata = { title: "Supplier portal" };

export default function Page() {
  return <PortalDashboard />;
}
