import type { Metadata } from "next";
import { AutoDebitResult } from "@/features/credit/auto-debit-result";

export const metadata: Metadata = { title: "bKash auto-debit", robots: { index: false } };

/** PUBLIC (06 §3, D-202): where bKash sends a customer back after an auto-debit agreement. */
export default async function Page({ searchParams }: PageProps<"/repay/auto-debit">) {
  const { ref } = await searchParams;
  return <AutoDebitResult reference={typeof ref === "string" ? ref : ""} />;
}
