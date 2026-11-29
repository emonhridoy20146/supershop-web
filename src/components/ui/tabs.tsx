"use client";

import { Tabs as TabsPrimitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export const Tabs = TabsPrimitive.Root;

export function TabsList({ className, ...props }: ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn("flex w-full gap-1 overflow-x-auto border-b", className)}
      {...props}
    />
  );
}

/** Keeps the chosen tab in view when the tab list scrolls sideways (narrow screens). */
function reveal(element: HTMLElement) {
  element.scrollIntoView({ block: "nearest", inline: "nearest" });
}

export function TabsTrigger({
  className,
  onFocus,
  onClick,
  ...props
}: ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      onFocus={(event) => {
        reveal(event.currentTarget);
        onFocus?.(event);
      }}
      onClick={(event) => {
        reveal(event.currentTarget);
        onClick?.(event);
      }}
      className={cn(
        "-mb-px inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground data-[state=active]:border-primary data-[state=active]:text-foreground sm:min-h-9",
        className,
      )}
      {...props}
    />
  );
}

export function TabsContent({ className, ...props }: ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content className={cn("pt-4 outline-none", className)} {...props} />;
}
