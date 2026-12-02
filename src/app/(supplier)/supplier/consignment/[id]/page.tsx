import type { Metadata } from "next";
import { PortalConsignmentPage } from "@/features/supplier-portal/collaboration";

export const metadata: Metadata = { title: "Consignment settlement" };

export default async function Page({ params }: PageProps<"/supplier/consignment/[id]">) {
  const { id } = await params;
  return <PortalConsignmentPage id={id} />;
}
