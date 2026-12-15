"use client";

import { House, Smartphone } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/states";
import { useSession } from "@/features/auth/session";
import { HandheldShell, TASK_ICONS } from "./shell";
import { tasksFor } from "./tasks";

/** `/m/home`: the handheld tasks this person may do, as big buttons. */
export function HandheldHome() {
  const { me, can } = useSession();
  const tasks = tasksFor(can);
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
                  <Icon className="size-7 text-primary" aria-hidden />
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
