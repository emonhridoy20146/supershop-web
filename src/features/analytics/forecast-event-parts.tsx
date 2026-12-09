"use client";

import { Badge } from "@/components/ui/badge";
import { upliftText } from "./forecast-model";

export const EVENTS = "/analytics/events";
export const EVENT_CALENDAR = `${EVENTS}/calendar`;

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Not saved. Try again.";
}

export function ActiveBadge({ active }: { active: boolean }) {
  return <Badge tone={active ? "success" : "neutral"}>{active ? "Active" : "Off"}</Badge>;
}

export function Uplift({ bp }: { bp: number }) {
  return (
    <span className={bp < 0 ? "text-destructive-strong" : "text-success-strong"}>
      {upliftText(bp)}
    </span>
  );
}
