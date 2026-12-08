import type { Metadata } from "next";
import { InvestorPortalAccount } from "@/features/investors/portal";

export const metadata: Metadata = { title: "Account statement" };

export default function Page() {
  return <InvestorPortalAccount />;
}
