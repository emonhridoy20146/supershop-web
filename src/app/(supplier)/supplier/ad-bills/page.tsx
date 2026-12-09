import type { Metadata } from "next";
import { PortalAdBills } from "@/features/supplier-portal/ads";

export const metadata: Metadata = { title: "Ad bills" };

export default function Page() {
  return <PortalAdBills />;
}
