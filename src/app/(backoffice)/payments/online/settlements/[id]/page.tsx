import type { Metadata } from "next";
import { SettlementPage } from "@/features/online-payments/settlements";

export const metadata: Metadata = { title: "Gateway settlement" };

export default async function Page({ params }: PageProps<"/payments/online/settlements/[id]">) {
  const { id } = await params;
  return <SettlementPage id={id} />;
}
