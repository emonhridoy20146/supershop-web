import type { Metadata } from "next";
import { PortalReturnPage } from "@/features/supplier-portal/pages";

export const metadata: Metadata = { title: "Return" };

export default async function Page({ params }: PageProps<"/supplier/returns/[id]">) {
  const { id } = await params;
  return <PortalReturnPage id={id} />;
}
