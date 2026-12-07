import type { Metadata } from "next";
import { PublicUnsubscribe } from "@/features/marketing/public-pages";

export const metadata: Metadata = { title: "Unsubscribe", robots: { index: false } };

/** PUBLIC (06 §3, D-168): the opt-out link in marketing messages; the signature is the credential. */
export default async function Page({ params }: PageProps<"/u/[token]">) {
  const { token } = await params;
  return <PublicUnsubscribe token={token} />;
}
