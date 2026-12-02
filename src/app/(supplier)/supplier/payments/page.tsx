import type { Metadata } from "next";
import { PortalPayments } from "@/features/supplier-portal/pages";

export const metadata: Metadata = { title: "Payments" };

export default function Page() {
  return <PortalPayments />;
}
