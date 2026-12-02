import type { Metadata } from "next";
import { PortalDocuments } from "@/features/supplier-portal/collaboration";

export const metadata: Metadata = { title: "Documents" };

export default function Page() {
  return <PortalDocuments />;
}
