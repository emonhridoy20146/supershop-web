import type { Metadata } from "next";
import { PortalDeliveryPage } from "@/features/supplier-portal/collaboration";

export const metadata: Metadata = { title: "Shipping notice" };

export default async function Page({ params }: PageProps<"/supplier/deliveries/[id]">) {
  const { id } = await params;
  return <PortalDeliveryPage id={id} />;
}
