"use client";

import { formatQty, MILLI, milliQty, parseQty, type MilliQty } from "@supershop/shared";
import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { inputClassName } from "@/components/ui/input";
import { cn } from "@/lib/cn";

type InputProps = Omit<ComponentProps<"input">, "value" | "onChange" | "type" | "inputMode">;

/**
 * Quantity entry in milli-units (05 §6): whole numbers for pieces, up to three decimals for
 * weight and volume, with the unit as a suffix (07 §2).
 */
export function QtyInput({
  value,
  onChange,
  onInputError,
  unit,
  allowsFraction,
  className,
  onBlur,
  onFocus,
  ...props
}: InputProps & {
  value: MilliQty | null;
  onChange: (value: MilliQty | null) => void;
  onInputError?: (message: string | null) => void;
  unit: string;
  allowsFraction: boolean;
}) {
  const [text, setText] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  // Focus reformats the text, which drops the browser's select-all; select it again right after
  // that render so typing after Tab replaces the amount instead of appending to it.
  const selectOnRender = useRef(false);
  useLayoutEffect(() => {
    if (!selectOnRender.current) return;
    selectOnRender.current = false;
    if (inputRef.current && document.activeElement === inputRef.current) inputRef.current.select();
  });
  const display = text ?? (value === null ? "" : formatQty(value));

  const commit = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed === "") {
      onInputError?.(null);
      onChange(null);
      return;
    }
    try {
      const parsed = parseQty(trimmed);
      if (parsed < 0) {
        onInputError?.("The quantity cannot be negative");
        return;
      }
      if (!allowsFraction && parsed % MILLI !== 0) {
        onInputError?.(`Enter whole ${unit}`);
        return;
      }
      onInputError?.(null);
      onChange(milliQty(parsed));
    } catch {
      onInputError?.(
        allowsFraction ? "Enter a quantity with at most three decimals" : `Enter whole ${unit}`,
      );
    }
  };

  return (
    <div className={cn("relative", className)}>
      <input
        {...props}
        ref={inputRef}
        type="text"
        inputMode={allowsFraction ? "decimal" : "numeric"}
        autoComplete="off"
        value={display}
        onFocus={(event) => {
          selectOnRender.current = true;
          setText(display);
          onFocus?.(event);
        }}
        onChange={(event) => {
          setText(event.target.value);
          commit(event.target.value);
        }}
        onBlur={(event) => {
          setText(null);
          onBlur?.(event);
        }}
        className={cn(inputClassName, "pr-14 text-right tabular-nums")}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-3 grid place-content-center text-sm text-muted-foreground"
      >
        {unit}
      </span>
    </div>
  );
}
