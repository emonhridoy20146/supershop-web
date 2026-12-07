import type { Metadata } from "next";
import { SettlementsList } from "@/features/online-payments/settlements";

export const metadata: Metadata = { title: "Gateway settlements" };

/** PAY-07: the gateways' payouts into the bank. */
export default function Page() {
  return <SettlementsList />;
}
