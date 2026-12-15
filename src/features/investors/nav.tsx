"use client";

import { Building2, HandCoins, Handshake, ReceiptText } from "lucide-react";
import { SectionTabs } from "@/components/section-tabs";

import {
  FRANCHISE,
  INVESTOR_CHARGES,
  INVESTOR_SETTLEMENTS,
  INVESTOR_STORES,
  INVESTORS,
} from "./routes";

export { FRANCHISE, INVESTOR_CHARGES, INVESTOR_SETTLEMENTS, INVESTOR_STORES, INVESTORS };

/** FRN-01…04: the investor stores section — every tab needs only `investor.view`. */
export function FranchiseNav() {
  return (
    <SectionTabs
      label="Investor stores"
      tabs={[
        { href: INVESTORS, label: "Investors", icon: HandCoins },
        { href: INVESTOR_STORES, label: "Store agreements", icon: Building2 },
        { href: INVESTOR_CHARGES, label: "Charges", icon: ReceiptText },
        { href: INVESTOR_SETTLEMENTS, label: "Settlements", icon: Handshake },
      ]}
    />
  );
}
