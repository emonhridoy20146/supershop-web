"use client";

import { formatBDT, paisa, parseTaka, type Paisa } from "@supershop/shared";
import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { inputClassName } from "@/components/ui/input";
import { cn } from "@/lib/cn";

type InputProps = Omit<ComponentProps<"input">, "value" | "onChange" | "type" | "inputMode">;

/**
 * Types taka, stores paisa (05 §6). Right-aligned with a ৳ prefix and no spinner. More than two
 * decimals is an error, never silently rounded (07 §1.4). `onChange` receives paisa or null.
 */
export function MoneyInput({
  value,
  onChange,
  onInputError,
  allowNegative = false,
  className,
  onBlur,
  onFocus,
  ...props
}: InputProps & {
  value: Paisa | null;
  onChange: (value: Paisa | null) => void;
  /** Told when the typed text is not an amount (to show a field error). */
  onInputError?: (message: string | null) => void;
  allowNegative?: boolean;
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
  const display = text ?? (value === null ? "" : formatBDT(value, { symbol: false }));

  const commit = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed === "") {
      onInputError?.(null);
      onChange(null);
      return;
    }
    try {
      const parsed = parseTaka(trimmed);
      if (parsed < 0 && !allowNegative) {
        onInputError?.("The amount cannot be negative");
        return;
      }
      onInputError?.(null);
      onChange(paisa(parsed));
    } catch {
      onInputError?.("Enter an amount with at most two decimals, e.g. 1250.50");
    }
  };

  return (
    <div className={cn("relative", className)}>
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-3 grid place-content-center text-muted-foreground"
      >
        ৳
      </span>
      <input
        {...props}
        ref={inputRef}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={display}
        onFocus={(event) => {
          selectOnRender.current = true;
          setText(value === null ? "" : formatBDT(value, { symbol: false }).replaceAll(",", ""));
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
        className={cn(inputClassName, "pl-7 text-right tabular-nums")}
      />
    </div>
  );
}
