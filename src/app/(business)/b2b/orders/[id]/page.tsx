import type { Metadata } from "next";
import { PortalOrder } from "@/features/business-portal/documents";

export const metadata: Metadata = { title: "Order" };

export default async function Page({ params }: PageProps<"/b2b/orders/[id]">) {
  const { id } = await params;
  return <PortalOrder id={id} />;
}
