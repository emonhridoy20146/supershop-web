import type { Metadata } from "next";
import { RepayResult } from "@/features/credit/repay-result";

export const metadata: Metadata = { title: "Your payment", robots: { index: false } };

/** PUBLIC (06 §3, D-201): where a gateway sends a customer back after paying credit dues. */
export default async function Page({ searchParams }: PageProps<"/repay/result">) {
  const { ref } = await searchParams;
  return <RepayResult reference={typeof ref === "string" ? ref : ""} />;
}
