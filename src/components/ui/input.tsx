import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

/** 16 px text on phones prevents zoom on focus (05 §5). */
export const inputClassName =
  "flex h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 py-1 text-base transition-[border-color] duration-150 placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive sm:h-9 sm:text-sm";

export function Input({ className, type = "text", ...props }: ComponentProps<"input">) {
  return <input type={type} className={cn(inputClassName, className)} {...props} />;
}
