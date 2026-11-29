import { formatBDT, formatQty, type MilliQty, type Paisa } from "@supershop/shared";
import { cn } from "@/lib/cn";

/**
 * Money is always shown through formatBDT (rule 7): tabular figures, never truncated, negative
 * in the destructive colour with a minus sign, zero as ৳0.00 (05 §8).
 */
export function Money({ value, className }: { value: Paisa; className?: string }) {
  return (
    <span
      className={cn(
        "whitespace-nowrap tabular-nums",
        value < 0 && "text-destructive-strong",
        className,
      )}
    >
      {formatBDT(value)}
    </span>
  );
}

/** A quantity with its unit: "2 pc", "1.250 kg". */
export function Qty({
  value,
  unit,
  className,
}: {
  value: MilliQty;
  unit?: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "whitespace-nowrap tabular-nums",
        value < 0 && "text-destructive-strong",
        className,
      )}
    >
      {formatQty(value)}
      {unit ? <span className="ml-1 text-muted-foreground">{unit}</span> : null}
    </span>
  );
}
