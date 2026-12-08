import type { Metadata } from "next";
import { DisputesList } from "@/features/online-payments/disputes";

export const metadata: Metadata = { title: "Payment disputes" };

/** PAY-11: chargebacks against paid payments. */
export default function Page() {
  return <DisputesList />;
}
