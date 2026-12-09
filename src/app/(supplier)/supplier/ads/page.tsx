import type { Metadata } from "next";
import { PortalAdBookings } from "@/features/supplier-portal/ads";

export const metadata: Metadata = { title: "Ads" };

export default function Page() {
  return <PortalAdBookings />;
}
