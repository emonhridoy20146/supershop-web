"use client";

import { Landmark, TicketPercent } from "lucide-react";
import { SectionTabs } from "@/components/section-tabs";
import { PROMOTION_FUNDERS } from "./funder-model";

/** Promotions and the register of who pays for them (PRC-15). */
export function PromotionsNav() {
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
            (pathname.startsWith("/promotions/") && !pathname.startsWith(PROMOTION_FUNDERS)),
        },
        { href: PROMOTION_FUNDERS, label: "Funders", icon: Landmark },
      ]}
    />
  );
}
