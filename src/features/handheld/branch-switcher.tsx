"use client";

import { Check, ChevronDown, Store } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Alert } from "@/components/ui/alert";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useSession } from "@/features/auth/session";
import { cn } from "@/lib/cn";
import { useBranchLockReason } from "./branch-lock";

/**
 * The branch this handheld works in, on every staff screen. It decides where stock is counted,
 * received and picked. Someone with more than one branch taps it to change; the switch refetches
 * every branch-scoped list and is refused while a task is open on screen.
 */
export function HandheldBranch() {
  const { me, activeBranch, setActiveBranch } = useSession();
  const locked = useBranchLockReason();
  const [open, setOpen] = useState(false);
  if (me.branches.length === 0 || activeBranch === null) {
    return <p className="text-sm text-destructive-strong">No branch assigned. Ask the owner.</p>;
  }
  const label = (
    <>
      <Store className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="font-mono text-xs text-muted-foreground">{activeBranch.code}</span>
      <span className="min-w-0 truncate">{activeBranch.name}</span>
    </>
  );
  if (me.branches.length === 1) {
    return (
      <p className="flex min-w-0 items-center gap-1.5 text-sm" aria-label="Branch">
        {label}
      </p>
    );
  }
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        className="-mx-2 flex min-h-11 min-w-0 max-w-full items-center gap-1.5 rounded-md px-2 text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
        aria-label={`Branch: ${activeBranch.name}. Change branch`}
      >
        {label}
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </SheetTrigger>
      <SheetContent
        side="bottom"
        onCloseAutoFocus={(event) => {
          // A wedge scanner types into the focused field: give the scan box its focus back.
          const scan = document.querySelector<HTMLInputElement>("main [data-scan-field]");
          if (!scan) return;
          event.preventDefault();
          scan.focus();
        }}
        className="mx-auto max-w-xl pb-[max(1rem,env(safe-area-inset-bottom))]"
      >
        <SheetTitle className="text-lg font-semibold">Work in branch</SheetTitle>
        <SheetDescription className="text-sm text-muted-foreground">
          Counts, receipts, put-aways and picks are recorded in the branch chosen here.
        </SheetDescription>
        {locked ? (
          <Alert tone="warning" title="Finish this task first">
            {locked}
          </Alert>
        ) : null}
        <ul className="flex flex-col gap-2">
          {me.branches.map((branch) => {
            const current = branch.id === activeBranch.id;
            return (
              <li key={branch.id}>
                <button
                  type="button"
                  disabled={locked !== null && !current}
                  aria-current={current ? "true" : undefined}
                  onClick={() => {
                    setOpen(false);
                    if (current) return;
                    setActiveBranch(branch.id);
                    toast.success(`Now working in ${branch.name}`);
                  }}
                  className={cn(
                    "flex min-h-14 w-full items-center gap-3 rounded-lg border px-4 text-left text-base focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50",
                    current
                      ? "border-primary bg-primary/5 font-medium"
                      : "bg-background hover:bg-accent",
                  )}
                >
                  <span className="w-12 font-mono text-sm text-muted-foreground">
                    {branch.code}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{branch.name}</span>
                  {current ? (
                    <Check className="size-5 text-primary" aria-label="Current branch" />
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      </SheetContent>
    </Sheet>
  );
}
