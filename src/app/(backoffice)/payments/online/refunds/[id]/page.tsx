import type { Metadata } from "next";
import { OnlineRefundPage } from "@/features/online-payments/refunds";

export const metadata: Metadata = { title: "Gateway refund" };

export default async function Page({ params }: PageProps<"/payments/online/refunds/[id]">) {
  const { id } = await params;
  return <OnlineRefundPage id={id} />;
}
