"use client";

import { Camera, ChartColumn, Images, ScanEye } from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { FINDINGS, PICTURES, PILOT_REPORT, SHELF_CAMERAS } from "./model";

const OTHER_VIEWS = [FINDINGS, PICTURES, PILOT_REPORT];

const TABS: readonly SectionTab[] = [
  {
    href: SHELF_CAMERAS,
    label: "Cameras",
    icon: Camera,
    match: (pathname) =>
      pathname.startsWith(SHELF_CAMERAS) && !OTHER_VIEWS.some((view) => pathname.startsWith(view)),
  },
  { href: FINDINGS, label: "Findings", icon: ScanEye },
  { href: PICTURES, label: "Pictures", icon: Images },
  { href: PILOT_REPORT, label: "Pilot report", icon: ChartColumn },
];

/** INT-17 (D-218): the pilot's views, under the Inventory section's own tabs. */
export function ShelfCameraNav() {
  return <SectionTabs label="Shelf cameras" tabs={TABS} />;
}
