import type { Metadata } from "next";
import { OnlinePaymentsList } from "@/features/online-payments/payments";

export const metadata: Metadata = { title: "Online payments" };

/** INT-01, INT-02 (task 7.19 on 7.8): payments taken through gateways and dynamic QR codes. */
export default function Page() {
  return <OnlinePaymentsList />;
}
