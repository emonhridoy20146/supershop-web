import type { Metadata } from "next";
import { PublicStatement } from "@/features/credit/public-statement";

export const metadata: Metadata = { title: "Your statement", robots: { index: false } };

/** PUBLIC (06 §3, D-125): the monthly statement link sent by SMS; the token is the credential. */
export default async function Page({ params }: PageProps<"/st/[token]">) {
  const { token } = await params;
  return <PublicStatement token={token} />;
}
