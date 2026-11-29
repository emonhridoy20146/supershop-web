import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

const tones = {
  info: { icon: Info, className: "border-info/40 bg-info-soft text-info-strong" },
  success: {
    icon: CheckCircle2,
    className: "border-success/40 bg-success-soft text-success-strong",
  },
  warning: {
    icon: AlertTriangle,
    className: "border-warning/50 bg-warning-soft text-warning-strong",
  },
  destructive: {
    icon: XCircle,
    className: "border-destructive/40 bg-destructive-soft text-destructive-strong",
  },
} as const;

/** Inline message with an icon, never colour alone (05 §3). */
export function Alert({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: keyof typeof tones;
  title: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  const { icon: Icon, className: toneClass } = tones[tone];
  return (
    <div
      role={tone === "destructive" ? "alert" : "status"}
      className={cn("flex gap-3 rounded-md border p-3 text-sm", toneClass, className)}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="font-medium">{title}</p>
        {children ? <div className="text-foreground/80">{children}</div> : null}
      </div>
    </div>
  );
}
