import type { Metadata } from "next";
import { PortalChallan } from "@/features/business-portal/documents";

export const metadata: Metadata = { title: "Delivery" };

export default async function Page({ params }: PageProps<"/b2b/challans/[id]">) {
  const { id } = await params;
  return <PortalChallan id={id} />;
}
