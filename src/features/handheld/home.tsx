"use client";

import { ChevronRight, Smartphone } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/states";
import { useSession } from "@/features/auth/session";
import { HandheldShell } from "./shell";
import { tasksFor } from "./tasks";

/** `/m/home`: the handheld tasks this person may do, as big buttons. */
export function HandheldHome() {
  const { me, can } = useSession();
  const tasks = tasksFor(can);
  return (
    <HandheldShell title="Howlader Supershop staff">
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
        <ul className="flex flex-col gap-3">
          {tasks.map((task) => (
            <li key={task.href}>
              <Link
                href={task.href}
                className="flex min-h-20 items-center gap-3 rounded-xl border bg-card p-4 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-lg font-semibold">{task.label}</span>
                  <span className="text-sm text-muted-foreground">{task.description}</span>
                </span>
                <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </HandheldShell>
  );
}
