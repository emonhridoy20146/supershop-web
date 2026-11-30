import type { Metadata } from "next";
import { PublicReceipt } from "@/features/sales/public-receipt";

export const metadata: Metadata = { title: "Your receipt", robots: { index: false } };

/** PUBLIC (06 §3): the receipt link a customer gets; the token is the credential. */
export default async function Page({ params }: PageProps<"/r/[token]">) {
  const { token } = await params;
  return <PublicReceipt token={token} />;
}
