import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Read-only facts as label/value pairs: side by side from 640 px, stacked on phones. */
export function DetailList({
  items,
  className,
}: {
  items: readonly { label: string; value: ReactNode }[];
  className?: string;
}) {
  return (
    <dl className={cn("flex flex-col divide-y rounded-md border text-sm", className)}>
      {items.map((item) => (
        <div
          key={item.label}
          className="flex flex-col gap-0.5 px-3 py-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4"
        >
          <dt className="shrink-0 text-muted-foreground">{item.label}</dt>
          <dd className="min-w-0 break-words sm:text-right">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
