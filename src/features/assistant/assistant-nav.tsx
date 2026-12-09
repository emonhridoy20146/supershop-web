"use client";

import { BookOpen, History, Sparkles } from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { ASSISTANT, CONVERSATIONS, SOPS } from "./model";

export function AssistantNav() {
  const tabs: SectionTab[] = [
    {
      href: ASSISTANT,
      label: "Ask",
      icon: Sparkles,
      match: (pathname) => pathname === ASSISTANT,
    },
    { href: CONVERSATIONS, label: "Conversations", icon: History },
    { href: SOPS, label: "SOP library", icon: BookOpen },
  ];
  return <SectionTabs label="Assistant" tabs={tabs} />;
}
