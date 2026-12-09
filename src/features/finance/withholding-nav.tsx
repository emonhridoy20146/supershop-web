"use client";

import { FileSpreadsheet, HandCoins, ScrollText } from "lucide-react";
import { SectionTabs } from "@/components/section-tabs";

/** FIN-08: withheld amounts and their rules. */
export function WithholdingNav() {
  return (
    <SectionTabs
      label="Withholding at source"
      tabs={[
        {
          href: "/accounting/withholding",
          label: "Withheld",
          icon: HandCoins,
          match: (pathname) =>
            pathname.startsWith("/accounting/withholding") &&
            !pathname.startsWith("/accounting/withholding/rules") &&
            !pathname.startsWith("/accounting/withholding/return"),
        },
        {
          href: "/accounting/withholding/return",
          label: "Quarterly return",
          icon: FileSpreadsheet,
        },
        { href: "/accounting/withholding/rules", label: "Rules", icon: ScrollText },
      ]}
    />
  );
}
