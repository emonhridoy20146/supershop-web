import type { Metadata } from "next";
import { PortalInvoices } from "@/features/business-portal/accounts";

export const metadata: Metadata = { title: "Invoices" };

export default function Page() {
  return <PortalInvoices />;
}
