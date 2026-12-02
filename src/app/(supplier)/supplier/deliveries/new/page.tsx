import type { Metadata } from "next";
import { PortalDeliveryNew } from "@/features/supplier-portal/collaboration";

export const metadata: Metadata = { title: "New shipping notice" };

export default async function Page({ searchParams }: PageProps<"/supplier/deliveries/new">) {
  const { order } = await searchParams;
  return <PortalDeliveryNew orderId={typeof order === "string" && order ? order : null} />;
}
