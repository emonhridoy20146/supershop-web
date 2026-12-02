import type { Metadata } from "next";
import { PortalReturns } from "@/features/supplier-portal/pages";

export const metadata: Metadata = { title: "Returns" };

export default function Page() {
  return <PortalReturns />;
}
