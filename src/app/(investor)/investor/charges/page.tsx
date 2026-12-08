import type { Metadata } from "next";
import { InvestorPortalCharges } from "@/features/investors/portal";

export const metadata: Metadata = { title: "Charges" };

export default function Page() {
  return <InvestorPortalCharges />;
}
