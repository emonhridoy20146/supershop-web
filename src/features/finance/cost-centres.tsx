"use client";

import { uuidv7, type CostCentreDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { Network, Pencil, Plus, Power, PowerOff } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useSession } from "@/features/auth/session";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { detailedError, useFinanceMutation } from "./common";

export const costCentreKeys = {
  list: (query: object) => ["finance", "cost-centres", query] as const,
};

/** The cost centres in use, optionally those a branch may charge (its own and business-wide). */
export function useCostCentres(options: { status?: "active" | "all"; enabled?: boolean } = {}) {
  const status = options.status ?? "active";
  return useQuery({
    queryKey: costCentreKeys.list({ status }),
    queryFn: () => api.get<CostCentreDto[]>("/cost-centres", { query: { status } }),
    enabled: options.enabled ?? true,
    staleTime: 60_000,
  });
}

/**
 * FIN-05: an optional cost centre for a line, limited to the business-wide ones and those of the
 * line's branch when it has one.
 */
export function CostCentreSelect({
  id,
  value,
  onChange,
  branchId,
  ariaLabel,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  branchId?: string | null;
  ariaLabel?: string;
}) {
  const { can } = useSession();
  const centres = useCostCentres({ enabled: can("account.view") || can("cost_centre.manage") });
  const options = (centres.data ?? [])
    .filter((centre) => !centre.branch || !branchId || centre.branch.id === branchId)
    .map((centre) => ({ value: centre.id, label: `${centre.code} · ${centre.name}` }));
  return (
    <SelectControl
      id={id}
      value={value}
      onChange={onChange}
      ariaLabel={ariaLabel}
      placeholder="No cost centre"
      noneLabel="No cost centre"
      disabled={options.length === 0}
      options={options}
    />
  );
}

/** FIN-05: departments (cost centres) that expenses and journal lines are charged to. */
export function CostCentresScreen() {
  const { can } = useSession();
  const manage = can("cost_centre.manage");
  const centres = useCostCentres({ status: "all" });
  const mutation = useFinanceMutation<CostCentreDto>();
  const [editing, setEditing] = useState<CostCentreDto | "new" | null>(null);
  const toggle = (centre: CostCentreDto) =>
    mutation.mutate(
      { method: "patch", path: `/cost-centres/${centre.id}`, body: { isActive: !centre.isActive } },
      {
        onSuccess: () =>
          toast.success(centre.isActive ? "Cost centre stopped" : "Cost centre in use again"),
        onError: (failure) => toast.error(detailedError(failure)),
      },
    );
  return (
    <>
      <PageHeader
        title="Cost centres"
        description="Departments — grocery, fresh, cosmetics, delivery — that expenses and journal lines are charged to, for the departmental profit and loss and budgets."
        primaryAction={
          manage ? (
            <Button onClick={() => setEditing("new")}>
              <Plus aria-hidden />
              New cost centre
            </Button>
          ) : undefined
        }
      />
      {centres.isPending ? (
        <PageSkeleton rows={4} />
      ) : centres.isError ? (
        <ErrorState error={centres.error} onRetry={() => void centres.refetch()} />
      ) : centres.data.length === 0 ? (
        <EmptyState
          icon={Network}
          title="No cost centres"
          description="Add the departments you want profit and budgets for."
        />
      ) : (
        <ul className="flex flex-col divide-y rounded-md border" aria-label="Cost centres">
          {centres.data.map((centre) => (
            <li key={centre.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3 text-sm">
              <span className="w-24 font-mono font-medium">{centre.code}</span>
              <span className="min-w-0 flex-1 basis-40">
                {centre.name}
                <span className="block text-xs text-muted-foreground">
                  {centre.branch ? `${centre.branch.code} · ${centre.branch.name}` : "Every branch"}
                </span>
              </span>
              {centre.isActive ? null : <Badge tone="neutral">Not in use</Badge>}
              {manage ? (
                <span className="flex gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditing(centre)}
                    aria-label={`Rename ${centre.code}`}
                  >
                    <Pencil aria-hidden />
                    Rename
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => toggle(centre)}
                    disabled={mutation.isPending}
                    aria-label={`${centre.isActive ? "Stop" : "Restart"} ${centre.code}`}
                  >
                    {centre.isActive ? <PowerOff aria-hidden /> : <Power aria-hidden />}
                    {centre.isActive ? "Stop" : "Restart"}
                  </Button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={editing !== null} onOpenChange={(open) => (open ? null : setEditing(null))}>
        <DialogContent>
          {editing ? (
            <CentreForm
              key={editing === "new" ? "new" : editing.id}
              centre={editing === "new" ? null : editing}
              onDone={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function CentreForm({ centre, onDone }: { centre: CostCentreDto | null; onDone: () => void }) {
  const { me } = useSession();
  const mutation = useFinanceMutation<CostCentreDto>();
  const [id] = useState(uuidv7);
  const [code, setCode] = useState(centre?.code ?? "");
  const [name, setName] = useState(centre?.name ?? "");
  const [branchId, setBranchId] = useState(centre?.branch?.id ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!centre && !/^[A-Za-z0-9-]{2,12}$/.test(code.trim()))
          return setProblem("Code: 2–12 letters, digits or -");
        if (name.trim() === "") return setProblem("Name the cost centre");
        setProblem(null);
        mutation.mutate(
          centre
            ? { method: "patch", path: `/cost-centres/${centre.id}`, body: { name: name.trim() } }
            : {
                method: "post",
                path: "/cost-centres",
                body: { id, code: code.trim(), name: name.trim(), branchId: branchId || null },
              },
          {
            onSuccess: () => {
              toast.success(centre ? "Cost centre renamed" : "Cost centre added");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>{centre ? `Rename ${centre.code}` : "New cost centre"}</DialogTitle>
        <DialogDescription>
          {centre
            ? "The code and branch stay as they are."
            : "A department of one branch, or one that spans every branch."}
        </DialogDescription>
      </DialogHeader>
      {centre ? null : (
        <>
          <Field id="centre-code" label="Code" required hint="2–12 letters, digits or -">
            <Input
              id="centre-code"
              value={code}
              maxLength={12}
              className="font-mono uppercase"
              onChange={(event) => setCode(event.target.value.toUpperCase())}
            />
          </Field>
          <Field id="centre-branch" label="Branch">
            <SelectControl
              id="centre-branch"
              value={branchId}
              onChange={setBranchId}
              placeholder="Every branch"
              noneLabel="Every branch"
              options={me.branches.map((branch) => ({
                value: branch.id,
                label: `${branch.code} · ${branch.name}`,
              }))}
            />
          </Field>
        </>
      )}
      <Field id="centre-name" label="Name" required>
        <Input
          id="centre-name"
          value={name}
          maxLength={80}
          placeholder="e.g. Fresh produce"
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <FormError message={problem ?? (mutation.isError ? detailedError(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {centre ? "Save" : "Add cost centre"}
        </Button>
      </DialogFooter>
    </form>
  );
}
