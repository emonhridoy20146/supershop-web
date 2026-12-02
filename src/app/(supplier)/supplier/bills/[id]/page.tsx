import type { Metadata } from "next";
import { PortalBillPage } from "@/features/supplier-portal/pages";

export const metadata: Metadata = { title: "Bill" };

export default async function Page({ params }: PageProps<"/supplier/bills/[id]">) {
  const { id } = await params;
  return <PortalBillPage id={id} />;
}
