"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  MAX_REGION_DEPTH,
  regionCodeSchema,
  textSchema,
  uuidv7,
  type RegionDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  CornerDownRight,
  Map as MapIcon,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { applyServerErrors, describedBy, Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { queryKeys } from "@/lib/query";
import { fetchAllPages } from "./api";
import { errorMessage, isStale, STATUS_FILTER_OPTIONS } from "./common";
import { SelectControl } from "./form-controls";
import { blankToNull } from "./form-values";

interface RegionNode {
  readonly region: RegionDto;
  readonly children: RegionNode[];
}

/** Regions as a tree in name order; a region whose parent is filtered out becomes a root. */
export function buildRegionTree(regions: readonly RegionDto[]): RegionNode[] {
  const nodes = new Map(
    regions.map((region) => [region.id, { region, children: [] as RegionNode[] }]),
  );
  const roots: RegionNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.region.parent ? nodes.get(node.region.parent.id) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  const sort = (list: RegionNode[]) => {
    list.sort((left, right) => left.region.name.localeCompare(right.region.name));
    for (const node of list) sort(node.children);
  };
  sort(roots);
  return roots;
}

function flatten(nodes: readonly RegionNode[], level = 0): { region: RegionDto; level: number }[] {
  return nodes.flatMap((node) => [
    { region: node.region, level },
    ...flatten(node.children, level + 1),
  ]);
}

/** How many levels a region has below it (0 for a leaf). */
function heightOf(node: RegionNode): number {
  return node.children.length === 0 ? 0 : 1 + Math.max(...node.children.map(heightOf));
}

function useRegions() {
  return useQuery({
    queryKey: queryKeys.regions({ every: "all" }),
    queryFn: () => fetchAllPages<RegionDto>("/regions", { status: "all", sort: "name" }),
  });
}

function useRegionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      id: string;
      create?: Record<string, unknown>;
      update?: Record<string, unknown>;
      action?: "deactivate" | "activate";
      reason?: string;
    }) => {
      if (input.create) return api.post<RegionDto>("/regions", input.create);
      if (input.update) return api.patch<RegionDto>(`/regions/${input.id}`, input.update);
      return api.post<RegionDto>(
        `/regions/${input.id}/${input.action ?? "activate"}`,
        input.action === "deactivate" ? { reason: input.reason } : undefined,
      );
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.regions() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.branches() }),
      ]),
  });
}

const formSchema = z.object({
  code: regionCodeSchema,
  name: textSchema(80),
  description: blankToNull(textSchema(300)),
  parentId: z.string(),
});
type FormInput = z.input<typeof formSchema>;
type FormOutput = z.output<typeof formSchema>;

type Editing = { mode: "create"; parentId: string } | { mode: "edit"; region: RegionDto };

function RegionForm({
  editing,
  tree,
  onClose,
}: {
  editing: Editing;
  tree: readonly RegionNode[];
  onClose: () => void;
}) {
  const mutation = useRegionMutation();
  const [id] = useState(() => uuidv7());
  const [formError, setFormError] = useState<string | null>(null);
  const current = editing.mode === "edit" ? editing.region : null;
  const form = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      code: current?.code ?? "",
      name: current?.name ?? "",
      description: current?.description ?? "",
      parentId: current
        ? (current.parent?.id ?? "")
        : editing.mode === "create"
          ? editing.parentId
          : "",
    },
  });
  const { errors, isSubmitting, isDirty } = form.formState;

  // A parent must leave room for this region and everything under it (at most 3 levels), and
  // can never be the region itself or one of its own sub-regions.
  const parentOptions = useMemo(() => {
    const own = current ? flatten(tree).find((item) => item.region.id === current.id) : undefined;
    const ownNode = (function find(nodes: readonly RegionNode[]): RegionNode | undefined {
      for (const node of nodes) {
        if (current && node.region.id === current.id) return node;
        const below = find(node.children);
        if (below) return below;
      }
      return undefined;
    })(tree);
    const height = ownNode ? heightOf(ownNode) : 0;
    const inside = new Set(ownNode ? flatten([ownNode]).map((item) => item.region.id) : []);
    return flatten(tree)
      .filter(
        (item) =>
          !inside.has(item.region.id) &&
          (item.region.isActive || item.region.id === own?.region.parent?.id) &&
          item.level + 1 + height < MAX_REGION_DEPTH,
      )
      .map((item) => ({
        value: item.region.id,
        label: item.region.path.length > 0 ? item.region.path.join(" › ") : item.region.name,
      }));
  }, [current, tree]);

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    const parentId = values.parentId === "" ? null : values.parentId;
    try {
      if (current) {
        const changes = {
          ...(values.name !== current.name ? { name: values.name } : {}),
          ...(values.description !== current.description
            ? { description: values.description }
            : {}),
          ...(parentId !== (current.parent?.id ?? null) ? { parentId } : {}),
        };
        if (Object.keys(changes).length > 0)
          await mutation.mutateAsync({
            id: current.id,
            update: { ...changes, ifUnmodifiedSince: current.updatedAt },
          });
        toast.success("Region saved");
      } else {
        const created = await mutation.mutateAsync({
          id,
          create: {
            id,
            code: values.code,
            name: values.name,
            description: values.description,
            parentId,
          },
        });
        toast.success(`Region ${created.name} added`);
      }
      onClose();
    } catch (error) {
      setFormError(
        isStale(error)
          ? "Someone else changed this region. Close this and open it again."
          : applyServerErrors(error, form.setError, ["code", "name", "description", "parentId"]),
      );
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{current ? `Edit ${current.name}` : "Add region"}</DialogTitle>
        <DialogDescription>
          Regions group branches for prices, reports and access, up to {MAX_REGION_DEPTH} levels
          deep.
        </DialogDescription>
      </DialogHeader>
      <FormError message={formError} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Field
          id="region-code"
          label="Code"
          required
          hint={current ? "Cannot change." : "2 to 8 letters or digits"}
          error={errors.code?.message}
        >
          <Input
            {...describedBy("region-code", errors.code?.message)}
            {...form.register("code")}
            maxLength={8}
            autoComplete="off"
            autoCapitalize="characters"
            className="font-mono uppercase"
            disabled={current !== null}
          />
        </Field>
        <Field
          id="region-name"
          label="Name"
          required
          error={errors.name?.message}
          className="md:col-span-2"
        >
          <Input
            {...describedBy("region-name", errors.name?.message)}
            {...form.register("name")}
            maxLength={80}
            autoComplete="off"
          />
        </Field>
      </div>
      <Field
        id="region-parent"
        label="Inside"
        hint="Leave as a top-level region, or place it inside another."
        error={errors.parentId?.message}
      >
        <Controller
          control={form.control}
          name="parentId"
          render={({ field }) => (
            <SelectControl
              id="region-parent"
              value={field.value}
              onChange={field.onChange}
              placeholder="Top level"
              noneLabel="Top level"
              options={parentOptions}
              invalid={Boolean(errors.parentId)}
              describedById={errors.parentId ? "region-parent-error" : "region-parent-hint"}
            />
          )}
        />
      </Field>
      <Field id="region-description" label="Description" error={errors.description?.message}>
        <Textarea
          {...describedBy("region-description", errors.description?.message)}
          {...form.register("description")}
          maxLength={300}
        />
      </Field>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={isSubmitting || (current !== null && !isDirty)}
          aria-busy={isSubmitting}
        >
          {isSubmitting ? "Saving…" : current ? "Save region" : "Add region"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** ORG-11: the region tree (at most three levels) that groups branches. */
export function RegionsManager() {
  const { can } = useSession();
  const regions = useRegions();
  const mutation = useRegionMutation();
  const [status, setStatus] = useState<"active" | "inactive" | "all">("active");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [confirming, setConfirming] = useState<RegionDto | null>(null);
  const canManage = can("branch.manage");

  const tree = useMemo(() => buildRegionTree(regions.data ?? []), [regions.data]);
  const rows = useMemo(() => {
    const shown = (regions.data ?? []).filter(
      (region) => status === "all" || region.isActive === (status === "active"),
    );
    return flatten(buildRegionTree(shown));
  }, [regions.data, status]);

  const addButton = canManage ? (
    <Button onClick={() => setEditing({ mode: "create", parentId: "" })}>
      <Plus aria-hidden />
      Add region
    </Button>
  ) : undefined;
  const deactivating = confirming?.isActive ?? false;

  return (
    <>
      <PageHeader
        title="Regions"
        description="Areas that group branches for price groups, reports and access."
        breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Regions" }]}
        primaryAction={addButton}
      />
      {regions.isError ? (
        <ErrorState error={regions.error} onRetry={() => void regions.refetch()} />
      ) : regions.isPending ? (
        <PageSkeleton rows={4} />
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="w-full sm:w-44">
              <SelectControl
                id="region-status"
                value={status}
                onChange={(next) => setStatus(next as typeof status)}
                placeholder="Status"
                ariaLabel="Status"
                options={STATUS_FILTER_OPTIONS}
              />
            </div>
            <span className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
              {rows.length} region{rows.length === 1 ? "" : "s"}
            </span>
          </div>
          {rows.length === 0 ? (
            <div className="rounded-lg border">
              <EmptyState
                icon={MapIcon}
                title={(regions.data ?? []).length === 0 ? "No regions yet" : "No regions match"}
                description={
                  (regions.data ?? []).length === 0
                    ? "Add regions such as a division, a district and an upazila, then place each branch in one."
                    : "Choose another status to see the rest."
                }
                action={(regions.data ?? []).length === 0 ? addButton : undefined}
              />
            </div>
          ) : (
            <ul className="flex flex-col divide-y rounded-lg border bg-card" aria-label="Regions">
              {rows.map(({ region, level }) => (
                <li
                  key={region.id}
                  className={cn(
                    "flex items-center gap-3 py-3 pr-2 sm:pr-3",
                    level === 0 && "pl-3 sm:pl-4",
                    level === 1 && "pl-6 sm:pl-10",
                    level >= 2 && "pl-9 sm:pl-16",
                  )}
                >
                  {level > 0 ? (
                    <CornerDownRight
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                  ) : null}
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{region.name}</span>
                      <span className="font-mono text-xs text-muted-foreground">{region.code}</span>
                      {region.isActive ? null : <StatusBadge status="inactive" />}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {region.branchCount > 0 ? (
                        <Link
                          href={`/settings/branches?regionId=${region.id}`}
                          className="underline-offset-4 hover:text-foreground hover:underline"
                        >
                          {region.branchCount} branch{region.branchCount === 1 ? "" : "es"}
                        </Link>
                      ) : (
                        "No branches"
                      )}
                      {region.description ? ` · ${region.description}` : ""}
                    </span>
                  </div>
                  {canManage ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Actions for ${region.name}`}
                        >
                          <MoreHorizontal aria-hidden />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setEditing({ mode: "edit", region })}>
                          <Pencil aria-hidden />
                          Edit
                        </DropdownMenuItem>
                        {region.isActive && region.depth < MAX_REGION_DEPTH ? (
                          <DropdownMenuItem
                            onSelect={() => setEditing({ mode: "create", parentId: region.id })}
                          >
                            <Plus aria-hidden />
                            Add a region inside
                          </DropdownMenuItem>
                        ) : null}
                        <DropdownMenuItem
                          destructive={region.isActive}
                          onSelect={() => setConfirming(region)}
                        >
                          {region.isActive ? <Ban aria-hidden /> : <RotateCcw aria-hidden />}
                          {region.isActive ? "Deactivate" : "Reactivate"}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          {editing ? (
            <RegionForm
              key={editing.mode === "edit" ? editing.region.id : `new-${editing.parentId}`}
              editing={editing}
              tree={tree}
              onClose={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={
          confirming ? `${deactivating ? "Deactivate" : "Reactivate"} ${confirming.name}?` : ""
        }
        description={
          deactivating
            ? "It can no longer be chosen for branches. A region that still has active branches or regions inside cannot be deactivated."
            : "The region can be chosen for branches again."
        }
        confirmLabel={deactivating ? "Deactivate region" : "Reactivate region"}
        destructive={deactivating}
        requireReason={deactivating}
        pending={mutation.isPending}
        onConfirm={(reason) => {
          if (!confirming) return;
          mutation.mutate(
            { id: confirming.id, action: deactivating ? "deactivate" : "activate", reason },
            {
              onSuccess: () => {
                toast.success(deactivating ? "Region deactivated" : "Region reactivated");
                setConfirming(null);
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          );
        }}
      />
    </>
  );
}
