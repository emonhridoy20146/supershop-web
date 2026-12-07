import type { Metadata } from "next";
import { PublicFeedback } from "@/features/marketing/public-pages";

export const metadata: Metadata = { title: "Your feedback", robots: { index: false } };

/** PUBLIC (06 §3, D-168): the feedback link sent after a purchase; the token is the credential. */
export default async function Page({ params }: PageProps<"/f/[token]">) {
  const { token } = await params;
  return <PublicFeedback token={token} />;
}
