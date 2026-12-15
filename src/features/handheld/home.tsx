"use client";

import {
  HANDHELD_SUMMARY_PERMISSIONS,
  type HandheldCountedTask,
  type HandheldSummaryDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { House, Smartphone } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/states";
import { useSession } from "@/features/auth/session";
import { api } from "@/lib/api";
import { HandheldShell, TASK_ICONS } from "./shell";
import { tasksFor } from "./tasks";

/** `/m/home`: the handheld tasks this person may do, as big buttons. */
export function HandheldHome() {
  const { me, can, activeBranch } = useSession();
  // Waiting work per task, in one call (design pass S2); the tiles work without it.
  const summary = useQuery({
    queryKey: ["handheld", "summary", activeBranch?.id ?? null],
    queryFn: () => api.get<HandheldSummaryDto>("/handheld/summary"),
    enabled: HANDHELD_SUMMARY_PERMISSIONS.some((permission) => can(permission)),
    refetchInterval: 60_000,
  });
  const waiting = (href: string): number | undefined =>
    summary.data?.counts[href.replace("/m/", "") as HandheldCountedTask];
  // Tasks with work waiting come first, in their usual order otherwise.
  const tasks = tasksFor(can)
    .map((task, index) => ({ task, index, count: waiting(task.href) ?? 0 }))
    .sort((a, b) => Number(b.count > 0) - Number(a.count > 0) || a.index - b.index)
    .map(({ task }) => task);
  return (
    <HandheldShell title="Your tasks">
      <p className="text-sm text-muted-foreground">
        Signed in as {me.user.name}. Add this page to your home screen to open it like an app.
      </p>
      {tasks.length === 0 ? (
        <EmptyState
          icon={Smartphone}
          title="Nothing to do on a handheld"
          description="Your roles have no handheld work. Ask the owner if you should pick, count or deliver."
        />
      ) : (
        // Tiles two to a row, so a phone shows every task at once (design pass S2).
        <ul className="grid grid-cols-2 gap-3">
          {tasks.map((task) => {
            const Icon = TASK_ICONS[task.href] ?? House;
            return (
              <li key={task.href}>
                <Link
                  href={task.href}
                  className="flex h-full min-h-32 flex-col gap-2 rounded-xl border bg-card p-4 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span className="flex items-start justify-between gap-2">
                    <Icon className="size-7 text-primary" aria-hidden />
                    {waiting(task.href) ? (
                      <Badge tone="info">{waiting(task.href)} waiting</Badge>
                    ) : null}
                  </span>
                  <span className="text-lg leading-tight font-semibold">{task.label}</span>
                  <span className="line-clamp-3 text-sm text-muted-foreground">
                    {task.description}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </HandheldShell>
  );
}
