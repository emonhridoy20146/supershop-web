"use client";

import { BarChart3, ListChecks, Repeat } from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { useSession } from "@/features/auth/session";

/** WFL-05: the tasks section — tasks, recurring checklists and completion by branch. */
export function TasksNav() {
  const { can } = useSession();
  const tabs: (SectionTab & { show: boolean })[] = [
    {
      href: "/tasks",
      label: "Tasks",
      icon: ListChecks,
      show: true,
      match: (pathname) =>
        pathname === "/tasks" ||
        (pathname.startsWith("/tasks/") &&
          !pathname.startsWith("/tasks/checklists") &&
          !pathname.startsWith("/tasks/completion")),
    },
    {
      href: "/tasks/checklists",
      label: "Recurring checklists",
      icon: Repeat,
      show: can("task.manage"),
    },
    { href: "/tasks/completion", label: "Completion", icon: BarChart3, show: can("task.manage") },
  ];
  return <SectionTabs label="Tasks" tabs={tabs.filter((tab) => tab.show)} />;
}
