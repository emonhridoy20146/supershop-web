"use client";

import {
  paisa,
  subtractPaisa,
  type PriceGroupDto,
  type PriceGroupPriceDto,
  type RegionDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { Ban, CheckCircle2, Layers, MapPin, Pencil } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DocumentPage } from "@/components/document-page";
import { Field } from "@/components/form/field";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { fetchAllPages } from "@/features/settings/api";
import { errorMessage, isStale } from "@/features/settings/common";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { priceGroupKeys, useAllPriceGroups, usePriceGroupMutation } from "./price-group-api";

function RegionsEditor({ group, editable }: { group: PriceGroupDto; editable: boolean }) {
  const mutation = usePriceGroupMutation();
  const regions = useQuery({
    queryKey: ["regions", { every: "active" }],
    queryFn: () => fetchAllPages<RegionDto>("/regions", { status: "active", sort: "name" }),
    staleTime: 60_000,
  });
  const groups = useAllPriceGroups("all");
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(group.regions.map((region) => region.id)),
  );
  const [error, setError] = useState<string | null>(null);
  if (regions.isPending || groups.isPending) return <PageSkeleton />;
  if (regions.isError)
    return <ErrorState error={regions.error} onRetry={() => void regions.refetch()} />;
  const holder = new Map<string, PriceGroupDto>();
  for (const other of groups.data ?? [])
    if (other.id !== group.id) for (const region of other.regions) holder.set(region.id, other);
  // Tree order: parents before their children.
  const ordered = [...regions.data].sort((a, b) =>
    a.path.join("/").localeCompare(b.path.join("/")),
  );
  const changed =
    selected.size !== group.regions.length ||
    group.regions.some((region) => !selected.has(region.id));

  if (ordered.length === 0)
    return (
      <EmptyState
        icon={MapPin}
        title="No regions yet"
        description="Set up regions under Settings → Regions, then give them to a price group."
        action={
          <Button variant="outline" asChild>
            <Link href="/settings/regions">Open regions</Link>
          </Button>
        }
      />
    );

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        Branches in these regions and their sub-regions take this group&apos;s prices. A region
        belongs to one group at most.
      </p>
      {!group.isActive ? (
        <Alert tone="info" title="This group is inactive">
          It gives no prices and takes no regions until it is activated again.
        </Alert>
      ) : null}
      <ul className="flex flex-col divide-y rounded-lg border">
        {ordered.map((region) => {
          const taken = holder.get(region.id);
          const id = `region-${region.id}`;
          return (
            <li
              key={region.id}
              className={cn("flex items-center gap-3 p-3", region.depth > 0 && "pl-8")}
            >
              <Checkbox
                id={id}
                checked={selected.has(region.id)}
                disabled={!editable || !group.isActive || taken !== undefined}
                onCheckedChange={(value) => {
                  setError(null);
                  setSelected((all) => {
                    const next = new Set(all);
                    if (value === true) next.add(region.id);
                    else next.delete(region.id);
                    return next;
                  });
                }}
              />
              <Label htmlFor={id} className="flex min-w-0 flex-1 flex-col items-start font-normal">
                <span className="font-medium">{region.name}</span>
                <span className="text-xs text-muted-foreground">
                  <span className="font-mono">{region.code}</span> · {region.branchCount} branch
                  {region.branchCount === 1 ? "" : "es"}
                  {region.parent ? ` · in ${region.parent.name}` : ""}
                  {taken ? ` · in group ${taken.code}` : ""}
                </span>
              </Label>
            </li>
          );
        })}
      </ul>
      {error ? (
        <p role="alert" className="text-sm font-medium text-destructive-strong">
          {error}
        </p>
      ) : null}
      {editable && group.isActive ? (
        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            disabled={!changed || mutation.isPending}
            onClick={() => setSelected(new Set(group.regions.map((region) => region.id)))}
          >
            Undo
          </Button>
          <Button
            disabled={!changed || mutation.isPending}
            aria-busy={mutation.isPending}
            onClick={() =>
              mutation.mutate(
                {
                  method: "put",
                  path: `/price-groups/${group.id}/regions`,
                  body: { regionIds: [...selected] },
                },
                {
                  onSuccess: () => toast.success("Regions saved"),
                  onError: (failure) => setError(errorMessage(failure)),
                },
              )
            }
          >
            {mutation.isPending ? "Saving…" : "Save regions"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function GroupPrices({ group }: { group: PriceGroupDto }) {
  const [page, setPage] = useState(1);
  const prices = useQuery({
    queryKey: priceGroupKeys.prices(group.id, { page }),
    queryFn: () =>
      api.list<PriceGroupPriceDto>(`/price-groups/${group.id}/prices`, {
        query: { page, pageSize: 50 },
      }),
    placeholderData: (previous) => previous,
  });
  if (prices.isPending) return <PageSkeleton />;
  if (prices.isError)
    return <ErrorState error={prices.error} onRetry={() => void prices.refetch()} />;
  const { data, meta } = prices.data;
  if (data.length === 0)
    return (
      <EmptyState
        icon={Layers}
        title="No group prices yet"
        description="Set one from a product's Prices tab: “Change price”, then choose this group."
      />
    );
  const pages = Math.max(1, Math.ceil(meta.total / meta.pageSize));
  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <caption className="sr-only">Prices of {group.name}</caption>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Item</TableHead>
              <TableHead className="text-right">Group price</TableHead>
              <TableHead className="text-right">Base price</TableHead>
              <TableHead className="text-right">Difference</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((row) => (
              <TableRow key={row.variant.id}>
                <TableCell>
                  <div className="flex min-w-40 flex-col">
                    <span className="font-medium">
                      {row.variant.name && row.variant.name !== row.productName
                        ? `${row.productName} · ${row.variant.name}`
                        : row.productName}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {row.variant.sku}
                    </span>
                  </div>
                </TableCell>
                <TableCell className="text-right font-medium">
                  <Money value={paisa(row.pricePaisa)} />
                </TableCell>
                <TableCell className="text-right">
                  <Money value={paisa(row.basePricePaisa)} />
                </TableCell>
                <TableCell className="text-right">
                  <Money value={subtractPaisa(paisa(row.pricePaisa), paisa(row.basePricePaisa))} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {pages > 1 ? (
        <div className="flex items-center justify-end gap-2 text-sm">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </Button>
          <span className="tabular-nums">
            {page} / {pages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function RenameDialog({
  group,
  open,
  onOpenChange,
}: {
  group: PriceGroupDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const mutation = usePriceGroupMutation();
  const [name, setName] = useState(group.name);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setName(group.name);
          setError(null);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim()) return setError("Enter a name");
            mutation.mutate(
              {
                method: "patch",
                path: `/price-groups/${group.id}`,
                body: { name: name.trim(), ifUnmodifiedSince: group.updatedAt },
              },
              {
                onSuccess: () => {
                  toast.success("Price group renamed");
                  onOpenChange(false);
                },
                onError: (failure) =>
                  setError(
                    isStale(failure)
                      ? "Someone else changed this group. Close and try again."
                      : errorMessage(failure),
                  ),
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>Rename {group.code}</DialogTitle>
            <DialogDescription>The code stays the same.</DialogDescription>
          </DialogHeader>
          <Field id="pg-rename" label="Name" required error={error ?? undefined}>
            <Input
              id="pg-rename"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={80}
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
              {mutation.isPending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PriceGroupPage({ id }: { id: string }) {
  const { can } = useSession();
  const mutation = usePriceGroupMutation();
  const [renaming, setRenaming] = useState(false);
  const [toggling, setToggling] = useState(false);
  const group = useQuery({
    queryKey: priceGroupKeys.detail(id),
    queryFn: () => api.get<PriceGroupDto>(`/price-groups/${id}`),
  });
  const crumbs = [{ label: "Price groups", href: "/products/price-groups" }];
  if (group.isPending || group.isError)
    return (
      <>
        <PageHeader title="Price group" breadcrumbs={crumbs} />
        {group.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={group.error} onRetry={() => void group.refetch()} />
        )}
      </>
    );
  const data = group.data;
  const editable = can("product.price.update");
  return (
    <>
      <DocumentPage
        title={`${data.code} · ${data.name}`}
        breadcrumbs={[...crumbs, { label: data.code }]}
        status={<StatusBadge status={data.isActive ? "active" : "inactive"} />}
        facts={[
          { label: "Branches", value: String(data.branchCount) },
          { label: "Prices", value: String(data.priceCount) },
        ]}
        actions={
          editable
            ? [
                { label: "Rename", icon: Pencil, onSelect: () => setRenaming(true) },
                data.isActive
                  ? {
                      label: "Deactivate",
                      icon: Ban,
                      destructive: true,
                      onSelect: () => setToggling(true),
                    }
                  : { label: "Activate", icon: CheckCircle2, onSelect: () => setToggling(true) },
              ]
            : []
        }
        tabs={[
          {
            value: "regions",
            label: `Regions (${data.regions.length})`,
            content: <RegionsEditor key={data.updatedAt} group={data} editable={editable} />,
          },
          {
            value: "prices",
            label: `Prices (${data.priceCount})`,
            content: <GroupPrices group={data} />,
          },
        ]}
        timeline={{ entityType: "price_group", entityId: data.id }}
      />
      <RenameDialog key={data.updatedAt} group={data} open={renaming} onOpenChange={setRenaming} />
      <ConfirmDialog
        open={toggling}
        onOpenChange={setToggling}
        title={data.isActive ? `Deactivate ${data.code}?` : `Activate ${data.code}?`}
        description={
          data.isActive
            ? "Its branches go back to the base price (or their own) at once, and scheduled changes to its prices will fail. Its prices are kept for when it is activated again."
            : "Its branches charge its prices again at once."
        }
        confirmLabel={data.isActive ? "Deactivate" : "Activate"}
        destructive={data.isActive}
        pending={mutation.isPending}
        onConfirm={() =>
          mutation.mutate(
            {
              method: "post",
              path: `/price-groups/${data.id}/${data.isActive ? "deactivate" : "activate"}`,
            },
            {
              onSuccess: () => {
                setToggling(false);
                toast.success(data.isActive ? "Price group deactivated" : "Price group activated");
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          )
        }
      />
    </>
  );
}
