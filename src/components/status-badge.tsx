import {
  Archive,
  Ban,
  CheckCircle2,
  CircleDashed,
  Clock,
  Lock,
  ShieldCheck,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";

type Tone = "neutral" | "primary" | "success" | "warning" | "destructive" | "info";

/**
 * One mapping from status to colour, icon and words for every screen (05 §6): status is never
 * colour alone. Modules add their document statuses here.
 */
export const STATUS_STYLES = {
  active: { tone: "success", icon: CheckCircle2, label: "Active" },
  inactive: { tone: "neutral", icon: Ban, label: "Inactive" },
  locked: { tone: "warning", icon: Lock, label: "Locked" },
  archived: { tone: "neutral", icon: Archive, label: "Archived" },
  system: { tone: "info", icon: ShieldCheck, label: "System" },
  draft: { tone: "neutral", icon: CircleDashed, label: "Draft" },
  pending: { tone: "warning", icon: Clock, label: "Pending" },
  approved: { tone: "info", icon: CheckCircle2, label: "Approved" },
  posted: { tone: "success", icon: CheckCircle2, label: "Posted" },
  completed: { tone: "success", icon: CheckCircle2, label: "Completed" },
  cancelled: { tone: "neutral", icon: XCircle, label: "Cancelled" },
  voided: { tone: "destructive", icon: XCircle, label: "Voided" },
  rejected: { tone: "destructive", icon: XCircle, label: "Rejected" },
} as const satisfies Record<string, { tone: Tone; icon: LucideIcon; label: string }>;

export type Status = keyof typeof STATUS_STYLES;

export function StatusBadge({ status, label }: { status: Status; label?: string }) {
  const style = STATUS_STYLES[status];
  return (
    <Badge tone={style.tone}>
      <style.icon aria-hidden />
      {label ?? style.label}
    </Badge>
  );
}
