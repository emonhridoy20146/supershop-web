"use client";

import { Boxes, Play } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { useForecastRun } from "./forecast-api";

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "That did not work. Try again.";
}

/** The run button's toast: "Forecast for 412 products at 3 branches". */
function runMessage(result: { branches: number; variants: number }, what: string): string {
  const many = (count: number, one: string, more: string) =>
    `${count.toLocaleString("en-US")} ${count === 1 ? one : more}`;
  return `${what} for ${many(result.variants, "product", "products")} at ${many(result.branches, "branch", "branches")}`;
}

export function RunButton({
  what,
  branchId,
  label,
  done,
}: {
  what: "forecasts" | "assortment";
  branchId: string;
  label: string;
  done: string;
}) {
  const run = useForecastRun(what);
  return (
    <Button
      onClick={() =>
        run.mutate(branchId, {
          onSuccess: (result) => toast.success(runMessage(result, done)),
          onError: (caught) => toast.error(errorText(caught)),
        })
      }
      disabled={run.isPending}
      aria-busy={run.isPending}
    >
      <Play aria-hidden />
      {run.isPending ? "Working it out…" : label}
    </Button>
  );
}

/** The branch the screen opens on: the active one, else the first the person may see. */
export function useDefaultBranch(): string {
  const { me, activeBranch } = useSession();
  return activeBranch?.id ?? me.branches[0]?.id ?? "";
}

export function NoBranches() {
  return (
    <EmptyState
      icon={Boxes}
      title="No branch to show"
      description="You are not assigned to a branch. Ask an administrator to add you to one."
    />
  );
}
