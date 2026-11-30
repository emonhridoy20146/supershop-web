import type { ComponentProps, ReactNode } from "react";
import { cn } from "./cn";

const VARIANTS = {
  primary: "bg-primary text-primary-foreground hover:bg-primary/90",
  outline: "border border-input bg-background hover:bg-accent hover:text-accent-foreground",
  ghost: "hover:bg-accent hover:text-accent-foreground",
  destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
  secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80",
} as const;

const SIZES = {
  sm: "h-9 px-3 text-sm",
  md: "h-11 px-4 text-sm",
  lg: "h-14 px-5 text-base",
  xl: "h-20 px-6 text-xl",
  icon: "size-11",
} as const;

/**
 * POS button: large touch targets (at least 44 px) and the keyboard shortcut shown on it
 * (05 §9, POS-13).
 */
export function PosButton({
  variant = "outline",
  size = "md",
  shortcut,
  className,
  children,
  type,
  ...props
}: ComponentProps<"button"> & {
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
  shortcut?: string;
  children?: ReactNode;
}) {
  return (
    <button
      type={type ?? "button"}
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap transition-[color,background-color,opacity] duration-150 ease-out disabled:pointer-events-none disabled:opacity-50 aria-busy:cursor-progress [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      aria-keyshortcuts={shortcut ? (shortcut === "Del" ? "Delete" : shortcut) : undefined}
      {...props}
    >
      {children}
      {shortcut ? (
        <Kbd
          className={
            variant === "primary"
              ? "border-primary-foreground/50 text-primary-foreground"
              : undefined
          }
        >
          {shortcut}
        </Kbd>
      ) : null}
    </button>
  );
}

export function Kbd({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <kbd
      className={cn(
        "rounded border px-1.5 py-0.5 font-mono text-[0.7em] leading-none font-medium text-muted-foreground",
        className,
      )}
    >
      {children}
    </kbd>
  );
}
