import type { Metadata } from "next";
import { ReceiptCapturePage } from "@/features/sales/receipt-capture";

export const metadata: Metadata = { title: "Get your receipt", robots: { index: false } };

/**
 * PUBLIC (06 §3, D-195): the customer display's QR page, where the customer leaves a number or
 * e-mail for the e-receipt; the token is the credential.
 */
export default async function Page({ params }: PageProps<"/rc/[token]">) {
  const { token } = await params;
  return <ReceiptCapturePage token={token} />;
}
