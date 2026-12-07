import type { Metadata } from "next";
import { OnlineRefundsList } from "@/features/online-payments/refunds";

export const metadata: Metadata = { title: "Gateway refunds" };

export default function Page() {
  return <OnlineRefundsList />;
}
