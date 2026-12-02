import type { Metadata } from "next";
import { PortalBills } from "@/features/supplier-portal/pages";

export const metadata: Metadata = { title: "Bills" };

export default function Page() {
  return <PortalBills />;
}
