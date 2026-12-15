"use client";

import { ChevronsUpDown, Store } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useSession } from "@/features/auth/session";

/** The branch the user works in; every branch-scoped call sends it as X-Branch-Id (04 §2). */
// The branch list loads when the switcher first opens (05 §11).
const BranchMenu = lazy(async () => ({ default: (await import("./branch-menu")).BranchMenu }));

export function BranchSwitcher() {
  const { me, activeBranch } = useSession();
  const [open, setOpen] = useState(false);
  if (me.branches.length === 0) {
    return <span className="text-sm text-muted-foreground">No branch assigned</span>;
  }
  if (me.branches.length === 1 && activeBranch) {
    return (
      <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
        <Store className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="font-mono text-xs text-muted-foreground">{activeBranch.code}</span>
        <span className="truncate">{activeBranch.name}</span>
      </span>
    );
  }
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className="min-w-0 max-w-64 justify-start px-2"
          aria-label={`Branch: ${activeBranch?.name ?? "none"}. Change branch`}
        >
          <Store className="text-muted-foreground" aria-hidden />
          <span className="font-mono text-xs text-muted-foreground">{activeBranch?.code}</span>
          <span className="truncate">{activeBranch?.name}</span>
          <ChevronsUpDown className="ml-auto opacity-60" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      {open ? (
        <Suspense fallback={null}>
          <BranchMenu />
        </Suspense>
      ) : null}
    </DropdownMenu>
  );
}
