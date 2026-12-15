"use client";

import { Check } from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { useSession } from "@/features/auth/session";

/** The branches the user works in, to switch between (04 §2: sent as X-Branch-Id). */
export function BranchMenu() {
  const { me, activeBranch, setActiveBranch } = useSession();
  return (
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
  );
}
