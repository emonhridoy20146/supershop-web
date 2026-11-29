"use client";

import { Toaster as Sonner } from "sonner";
import { useTheme } from "@/lib/preferences";

/** Toasts for background results (05 §7). Announced politely to screen readers by sonner. */
export function Toaster() {
  const { preference } = useTheme();
  return (
    <Sonner
      theme={preference}
      position="bottom-right"
      closeButton
      toastOptions={{ classNames: { toast: "border bg-popover text-popover-foreground" } }}
    />
  );
}
