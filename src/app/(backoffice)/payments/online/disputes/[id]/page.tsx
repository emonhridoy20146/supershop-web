import type { Metadata } from "next";
import { DisputePage } from "@/features/online-payments/disputes";

export const metadata: Metadata = { title: "Payment dispute" };

export default async function Page({ params }: PageProps<"/payments/online/disputes/[id]">) {
  const { id } = await params;
  return <DisputePage id={id} />;
}
