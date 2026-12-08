"use client";

import { HandCoins, Landmark, Scale, TicketPercent } from "lucide-react";
import { SectionTabs } from "@/components/section-tabs";
import { useSession } from "@/features/auth/session";
import { FUNDER_CLAIMS, FUNDER_RECONCILIATION } from "@/features/funder-claims/claim-model";
import { PROMOTION_FUNDERS } from "./funder-model";

const OTHER_TABS = [PROMOTION_FUNDERS, FUNDER_CLAIMS, FUNDER_RECONCILIATION];

/** Promotions, who pays for them (PRC-15) and what they owe (PRC-19). */
export function PromotionsNav() {
  const { can } = useSession();
  return (
    <SectionTabs
      label="Promotions"
      tabs={[
        {
          href: "/promotions",
          label: "Promotions",
          icon: TicketPercent,
          match: (pathname) =>
            pathname === "/promotions" ||
            (pathname.startsWith("/promotions/") &&
              !OTHER_TABS.some((tab) => pathname.startsWith(tab))),
        },
        { href: PROMOTION_FUNDERS, label: "Funders", icon: Landmark },
        { href: FUNDER_CLAIMS, label: "Claims", icon: HandCoins },
        ...(can("funder_claim.manage")
          ? [{ href: FUNDER_RECONCILIATION, label: "Reconciliation", icon: Scale }]
          : []),
      ]}
    />
  );
}
