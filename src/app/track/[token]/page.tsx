import type { Metadata } from "next";
import { TrackPage } from "@/features/store/tracking";

export const metadata: Metadata = { title: "Track your order", robots: { index: false } };

/** PUBLIC (06 §3, D-172): the signed link to follow an online order; the token is the credential. */
export default async function Page({ params }: PageProps<"/track/[token]">) {
  const { token } = await params;
  return <TrackPage token={token} />;
}
