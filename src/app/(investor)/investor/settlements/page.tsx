import type { Metadata } from "next";
import { InvestorPortalSettlements } from "@/features/investors/portal";

export const metadata: Metadata = { title: "Settlements" };

export default function Page() {
  return <InvestorPortalSettlements />;
}
