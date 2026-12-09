"use client";

import type { TerminalSyncDto } from "@supershop/shared";
import {
  AlertTriangle,
  CheckCircle2,
  CircleDashed,
  OctagonAlert,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { formatDateTime, formatRelative } from "@/lib/format";
import { HEALTH_TEXT, type Level } from "./model";

const HEALTH_ICONS: Readonly<Record<TerminalSyncDto["health"], LucideIcon>> = {
  ok: CheckCircle2,
  warn: AlertTriangle,
  alert: OctagonAlert,
  unregistered: CircleDashed,
};

/** A counter's sync health: icon and words, never colour alone (05 §3). */
export function HealthBadge({ health }: { health: TerminalSyncDto["health"] }) {
  const Icon = HEALTH_ICONS[health];
  const text = HEALTH_TEXT[health];
  return (
    <Badge tone={text.tone}>
      <Icon aria-hidden />
      {text.label}
    </Badge>
  );
}

const LEVEL_CLASS: Readonly<Record<Level, string>> = {
  ok: "",
  warn: "text-warning-strong",
  alert: "text-destructive-strong",
};

/** A value that may be late or wrong: a warning icon and its words, coloured by level. */
export function LevelText({
  level,
  children,
  className,
}: {
  level: Level;
  children: ReactNode;
  className?: string;
}) {
  const Icon = level === "alert" ? OctagonAlert : AlertTriangle;
  return (
    <span className={cn("inline-flex items-center gap-1", LEVEL_CLASS[level], className)}>
      {level === "ok" ? null : (
        <Icon
          className="size-4 shrink-0"
          aria-label={level === "alert" ? "Action needed:" : "Warning:"}
        />
      )}
      {children}
    </span>
  );
}

/** "5 min ago", with the full time on hover; "Never" when it has not happened. */
export function When({ at, never = "Never" }: { at: string | null; never?: string }) {
  if (!at) return <span className="text-muted-foreground">{never}</span>;
  return (
    <time dateTime={at} title={formatDateTime(at)}>
      {formatRelative(at)}
    </time>
  );
}

/** The current time, ticking every `tickMs` (relative times and countdowns stay true). */
export function useNow(tickMs: number): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), tickMs);
    return () => window.clearInterval(timer);
  }, [tickMs]);
  return now;
}
