import type { Metadata } from "next";
import { InvestorPortalSettlement } from "@/features/investors/portal";

export const metadata: Metadata = { title: "Settlement" };

export default async function Page({ params }: PageProps<"/investor/settlements/[id]">) {
  const { id } = await params;
  return <InvestorPortalSettlement id={id} />;
}
