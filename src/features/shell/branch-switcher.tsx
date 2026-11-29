"use client";

import { Check, ChevronsUpDown, Store } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSession } from "@/features/auth/session";

/** The branch the user works in; every branch-scoped call sends it as X-Branch-Id (04 §2). */
export function BranchSwitcher() {
  const { me, activeBranch, setActiveBranch } = useSession();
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
    <DropdownMenu>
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
      <DropdownMenuContent align="start" className="max-h-80 overflow-y-auto">
        <DropdownMenuLabel>Work in branch</DropdownMenuLabel>
        {me.branches.map((branch) => (
          <DropdownMenuItem
            key={branch.id}
            onSelect={() => {
              if (branch.id === activeBranch?.id) return;
              setActiveBranch(branch.id);
              toast.success(`Now working in ${branch.name}`);
            }}
          >
            <span className="w-10 font-mono text-xs text-muted-foreground">{branch.code}</span>
            <span className="flex-1 truncate">{branch.name}</span>
            {branch.id === activeBranch?.id ? <Check aria-label="Current branch" /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
