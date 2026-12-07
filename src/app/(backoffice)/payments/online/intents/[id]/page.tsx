import type { Metadata } from "next";
import { OnlinePaymentPage } from "@/features/online-payments/payments";

export const metadata: Metadata = { title: "Online payment" };

export default async function Page({ params }: PageProps<"/payments/online/intents/[id]">) {
  const { id } = await params;
  return <OnlinePaymentPage id={id} />;
}
