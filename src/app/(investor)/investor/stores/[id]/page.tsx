import type { Metadata } from "next";
import { InvestorPortalStore } from "@/features/investors/portal";

export const metadata: Metadata = { title: "Store profit and loss" };

export default async function Page({ params }: PageProps<"/investor/stores/[id]">) {
  const { id } = await params;
  return <InvestorPortalStore id={id} />;
}
