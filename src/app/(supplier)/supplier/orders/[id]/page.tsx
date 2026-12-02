import type { Metadata } from "next";
import { PortalOrderPage } from "@/features/supplier-portal/pages";

export const metadata: Metadata = { title: "Purchase order" };

export default async function Page({ params }: PageProps<"/supplier/orders/[id]">) {
  const { id } = await params;
  return <PortalOrderPage id={id} />;
}
