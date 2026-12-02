import type { Metadata } from "next";
import { PortalConsignment } from "@/features/supplier-portal/collaboration";

export const metadata: Metadata = { title: "Consignment" };

export default function Page() {
  return <PortalConsignment />;
}
