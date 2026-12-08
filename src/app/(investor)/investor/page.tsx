import type { Metadata } from "next";
import { InvestorHome } from "@/features/investors/portal";

export const metadata: Metadata = { title: "Investor portal" };

export default function Page() {
  return <InvestorHome />;
}
