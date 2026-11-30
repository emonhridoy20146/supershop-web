import { formatBDT, paisa } from "@supershop/shared";
import { cn } from "./cn";

/** Money on the POS: always `formatBDT`, tabular figures. */
export function PosMoney({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn("tabular-nums whitespace-nowrap", className)}>
      {formatBDT(paisa(value))}
    </span>
  );
}
