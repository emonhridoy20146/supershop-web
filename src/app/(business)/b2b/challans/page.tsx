import type { Metadata } from "next";
import { PortalChallans } from "@/features/business-portal/documents";

export const metadata: Metadata = { title: "Deliveries" };

export default function Page() {
  return <PortalChallans />;
}
