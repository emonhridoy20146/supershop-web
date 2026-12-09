"use client";

import { BookOpenCheck, FileSignature } from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";

/** 7.X1: the pharmacy section — prescriptions and the dispensing register. */
export function PharmacyNav() {
  const tabs: SectionTab[] = [
    {
      href: "/pharmacy",
      label: "Prescriptions",
      icon: FileSignature,
      match: (pathname) =>
        pathname === "/pharmacy" || pathname.startsWith("/pharmacy/prescriptions"),
    },
    { href: "/pharmacy/register", label: "Dispensing register", icon: BookOpenCheck },
  ];
  return <SectionTabs label="Pharmacy" tabs={tabs} />;
}
