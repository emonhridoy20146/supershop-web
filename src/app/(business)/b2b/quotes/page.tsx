import type { Metadata } from "next";
import { PortalQuotes } from "@/features/business-portal/documents";

export const metadata: Metadata = { title: "Quotes" };

export default function Page() {
  return <PortalQuotes />;
}
