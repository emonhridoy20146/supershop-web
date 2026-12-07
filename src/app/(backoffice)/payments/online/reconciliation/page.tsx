import type { Metadata } from "next";
import { GatewayReconciliation } from "@/features/online-payments/reconciliation";

export const metadata: Metadata = { title: "Gateway reconciliation" };

export default function Page() {
  return <GatewayReconciliation />;
}
