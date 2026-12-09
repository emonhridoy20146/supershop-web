"use client";

import { FileCheck2, GitBranch, Inbox, ShieldAlert, UserRoundCheck } from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { useSession } from "@/features/auth/session";

/** WFL-01…04: the approvals section — everything waiting, the rule-based requests and set-up. */
export function ApprovalsNav() {
  const { can } = useSession();
  const tabs: (SectionTab & { show: boolean })[] = [
    {
      href: "/approvals",
      label: "Waiting for me",
      icon: Inbox,
      show: can("notification.view"),
      match: (pathname) => pathname === "/approvals",
    },
    {
      href: "/approvals/requests",
      label: "Approval requests",
      icon: FileCheck2,
      show: can("approval.view"),
    },
    {
      href: "/approvals/rules",
      label: "Rules",
      icon: GitBranch,
      show: can("approval_rule.manage"),
    },
    {
      href: "/approvals/delegations",
      label: "Delegations",
      icon: UserRoundCheck,
      show: can("approval.view"),
    },
    {
      href: "/approvals/duty-conflicts",
      label: "Duty conflicts",
      icon: ShieldAlert,
      show: can("approval_rule.manage"),
    },
  ];
  return <SectionTabs label="Approvals" tabs={tabs.filter((tab) => tab.show)} />;
}
