import type { Metadata } from "next";
import { PayPage } from "@/features/store/pay-page";

export const metadata: Metadata = { title: "Pay for your order", robots: { index: false } };

/** PUBLIC (06 §3, D-170): the signed link to pay an online order; the token is the credential. */
export default async function Page({ params }: PageProps<"/pay/[token]">) {
  const { token } = await params;
  return <PayPage token={token} />;
}
