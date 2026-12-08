"use client";

import { ArrowDownLeft, Landmark, ListChecks, QrCode, Scale, ShieldAlert } from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { useSession } from "@/features/auth/session";

const ROOT = "/payments/online";

const PAYMENTS_TAB: SectionTab = {
  href: ROOT,
  label: "Payments",
  icon: ListChecks,
  match: (pathname) => pathname === ROOT || pathname.startsWith(`${ROOT}/intents`),
};
const REFUNDS_TAB: SectionTab = { href: `${ROOT}/refunds`, label: "Refunds", icon: ArrowDownLeft };
const RECONCILIATION_TAB: SectionTab = {
  href: `${ROOT}/reconciliation`,
  label: "Reconciliation",
  icon: Scale,
};

/** PAY-07: shown to those who key and post the gateways' payouts. */
const SETTLEMENTS_TAB: SectionTab = {
  href: `${ROOT}/settlements`,
  label: "Settlements",
  icon: Landmark,
};

/** PAY-11: chargebacks, and each outlet's Bangla QR account. */
const DISPUTES_TAB: SectionTab = {
  href: `${ROOT}/disputes`,
  label: "Disputes",
  icon: ShieldAlert,
};
const BANGLA_QR_TAB: SectionTab = { href: `${ROOT}/bangla-qr`, label: "Bangla QR", icon: QrCode };

export function OnlinePaymentsNav() {
  const { can } = useSession();
  const tabs = [
    PAYMENTS_TAB,
    REFUNDS_TAB,
    ...(can("payment_gateway.reconcile") ? [SETTLEMENTS_TAB] : []),
    RECONCILIATION_TAB,
    DISPUTES_TAB,
    BANGLA_QR_TAB,
  ];
  return <SectionTabs label="Online payments" tabs={tabs} />;
}
