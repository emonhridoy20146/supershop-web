"use client";

import {
  LOCATION_TYPE_LABELS,
  LOCATION_TYPES,
  locationCodeSchema,
  textSchema,
  uuidv7,
  type CatalogSearchResultDto,
  type LocationDto,
  type LocationType,
  type MilliQty,
} from "@supershop/shared";
import {
  ArrowRightLeft,
  Ban,
  MapPin,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Star,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EntityPicker } from "@/components/entity-picker";
import { Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage, isStale } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { searchCatalog } from "@/features/suppliers/api";
import { useInventoryMutation, useLocations } from "./api";

function LocationForm({
  location,
  onClose,
}: {
  location: LocationDto | null;
  onClose: () => void;
}) {
  const mutation = useInventoryMutation();
  const [id] = useState(() => uuidv7());
  const [code, setCode] = useState(location?.code ?? "");
  const [name, setName] = useState(location?.name ?? "");
  const [type, setType] = useState<LocationType>(location?.type ?? "backroom");
  const [sellable, setSellable] = useState(location?.isSellable ?? false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const submit = () => {
    const problems: Record<string, string> = {};
    if (!location) {
      const check = locationCodeSchema.safeParse(code);
      if (!check.success) problems.code = check.error.issues[0]?.message ?? "Check the code";
    }
    const nameCheck = textSchema(60).safeParse(name);
    if (!nameCheck.success) problems.name = nameCheck.error.issues[0]?.message ?? "Enter a name";
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    setFormError(null);
    const request = location
      ? {
          method: "patch" as const,
          path: `/locations/${location.id}`,
          body: {
            ...(name.trim() !== location.name ? { name: name.trim() } : {}),
            ...(sellable !== location.isSellable ? { isSellable: sellable } : {}),
            ifUnmodifiedSince: location.updatedAt,
          },
        }
      : {
          method: "post" as const,
          path: "/locations",
          body: { id, code: code.trim(), name: name.trim(), type, isSellable: sellable },
        };
    mutation.mutate(request, {
      onSuccess: () => {
        toast.success(location ? "Location saved" : `Location ${code.trim().toUpperCase()} added`);
        onClose();
      },
      onError: (error) =>
        setFormError(
          isStale(error)
            ? "Someone else changed this location. Close this and open it again."
            : errorMessage(error),
        ),
    });
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>{location ? `Edit ${location.code}` : "Add location"}</DialogTitle>
        <DialogDescription>
          A place stock is kept in this branch: the shop floor, a back room, a cold room, a damaged
          goods shelf.
        </DialogDescription>
      </DialogHeader>
      <FormError message={formError} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Field
          id="location-code"
          label="Code"
          required
          hint={location ? "Cannot change." : "e.g. BACK2"}
          error={errors.code}
        >
          <Input
            id="location-code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            maxLength={12}
            autoComplete="off"
            className="font-mono uppercase"
            disabled={location !== null}
          />
        </Field>
        <Field
          id="location-name"
          label="Name"
          required
          error={errors.name}
          className="md:col-span-2"
        >
          <Input
            id="location-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={60}
            autoComplete="off"
          />
        </Field>
      </div>
      <Field
        id="location-type"
        label="Kind"
        required
        hint={location ? "Cannot change." : undefined}
      >
        <SelectControl
          id="location-type"
          value={type}
          onChange={(next) => {
            setType(next as LocationType);
            if (next === "damaged") setSellable(false);
            if (next === "floor") setSellable(true);
          }}
          placeholder="Choose"
          options={LOCATION_TYPES.map((value) => ({ value, label: LOCATION_TYPE_LABELS[value] }))}
          disabled={location !== null}
        />
      </Field>
      <SwitchRow
        id="location-sellable"
        label="Sales take stock from here"
        description={
          type === "damaged"
            ? "Damaged goods can never be sold."
            : "Off for stores the POS should not sell from."
        }
        checked={sellable}
        onCheckedChange={setSellable}
        disabled={type === "damaged"}
      />
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {mutation.isPending ? "Saving…" : location ? "Save location" : "Add location"}
        </Button>
      </DialogFooter>
    </form>
  );
}

interface MoveLine {
  readonly key: string;
  readonly item: CatalogSearchResultDto;
  readonly qty: MilliQty | null;
}

/** INV-02: moves stock between two locations of the branch (back room → shelf …). */
function MoveStockForm({
  locations,
  onClose,
}: {
  locations: readonly LocationDto[];
  onClose: () => void;
}) {
  const mutation = useInventoryMutation();
  const [id] = useState(() => uuidv7());
  const sellable = locations.find((location) => location.isDefault) ?? locations[0];
  const backroom = locations.find((location) => location.type === "backroom") ?? locations[1];
  const [from, setFrom] = useState(backroom?.id ?? "");
  const [to, setTo] = useState(sellable?.id && sellable.id !== backroom?.id ? sellable.id : "");
  const [reason, setReason] = useState("Shelf refill");
  const [lines, setLines] = useState<MoveLine[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const add = (item: CatalogSearchResultDto | null) => {
    if (!item) return;
    if (lines.some((line) => line.item.variantId === item.variantId)) {
      toast.info(`${item.sku} is already on the list`);
      return;
    }
    setLines((all) => [...all, { key: item.variantId, item, qty: null }]);
  };

  const submit = () => {
    const problems: Record<string, string> = {};
    if (!from) problems.from = "Choose where the stock is now";
    if (!to) problems.to = "Choose where it goes";
    if (from && from === to) problems.to = "Choose two different locations";
    if (!reason.trim()) problems.reason = "Give a reason";
    if (lines.length === 0) problems.lines = "Add at least one item";
    lines.forEach((line) => {
      if (line.qty === null || line.qty <= 0) problems[`qty-${line.key}`] = "Enter a quantity";
    });
    setErrors(problems);
    if (Object.values(problems).some(Boolean)) return;
    setFormError(null);
    mutation.mutate(
      {
        method: "post",
        path: "/stock-relocations",
        body: {
          id,
          fromLocationId: from,
          toLocationId: to,
          reason: reason.trim(),
          lines: lines.map((line) => ({ variantId: line.item.variantId, qtyMilli: line.qty })),
        },
      },
      {
        onSuccess: () => {
          toast.success(`Moved ${lines.length} item${lines.length === 1 ? "" : "s"}`);
          onClose();
        },
        onError: (error) => setFormError(errorMessage(error)),
      },
    );
  };

  const options = locations.map((location) => ({
    value: location.id,
    label: `${location.code} · ${location.name}`,
  }));

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>Move stock</DialogTitle>
        <DialogDescription>
          Between two locations of this branch. Batches move first-expiry-first-out.
        </DialogDescription>
      </DialogHeader>
      <FormError message={formError} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field id="move-from" label="From" required error={errors.from}>
          <SelectControl
            id="move-from"
            value={from}
            onChange={setFrom}
            placeholder="Choose"
            options={options}
            invalid={Boolean(errors.from)}
          />
        </Field>
        <Field id="move-to" label="To" required error={errors.to}>
          <SelectControl
            id="move-to"
            value={to}
            onChange={setTo}
            placeholder="Choose"
            options={options}
            invalid={Boolean(errors.to)}
          />
        </Field>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="move-add" className="text-sm font-medium">
          Items
        </label>
        <EntityPicker<CatalogSearchResultDto>
          id="move-add"
          value={null}
          onChange={add}
          search={searchCatalog}
          onScan={async (code) => (await searchCatalog(code))[0] ?? null}
          getKey={(item) => item.variantId}
          renderOption={(item) => (
            <span className="flex min-w-0 flex-col">
              <span className="truncate">
                {item.variantName && item.variantName !== item.productName
                  ? `${item.productName} · ${item.variantName}`
                  : item.productName}
              </span>
              <span className="font-mono text-xs text-muted-foreground">{item.sku}</span>
            </span>
          )}
          renderValue={(item) => item.productName}
          placeholder="Search or scan to add an item"
          queryKey={["catalog", "search"]}
        />
        {errors.lines ? (
          <p role="alert" className="text-xs font-medium text-destructive-strong">
            {errors.lines}
          </p>
        ) : null}
      </div>
      {lines.length > 0 ? (
        <ul className="flex flex-col divide-y rounded-md border" aria-label="Items to move">
          {lines.map((line) => (
            <li key={line.key} className="flex flex-wrap items-center gap-2 p-2">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium">{line.item.productName}</span>
                <span className="font-mono text-xs text-muted-foreground">{line.item.sku}</span>
              </span>
              <div className="flex w-36 flex-col gap-0.5">
                <QtyInput
                  aria-label={`Quantity of ${line.item.sku}`}
                  value={line.qty}
                  onChange={(qty) =>
                    setLines((all) =>
                      all.map((item) => (item.key === line.key ? { ...item, qty } : item)),
                    )
                  }
                  onInputError={(message) =>
                    setErrors((all) => ({ ...all, [`qty-${line.key}`]: message ?? "" }))
                  }
                  unit={line.item.unitCode}
                  allowsFraction={line.item.saleType !== "piece"}
                />
                {errors[`qty-${line.key}`] ? (
                  <span role="alert" className="text-xs font-medium text-destructive-strong">
                    {errors[`qty-${line.key}`]}
                  </span>
                ) : null}
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Remove ${line.item.sku}`}
                onClick={() => setLines((all) => all.filter((item) => item.key !== line.key))}
              >
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <Field id="move-reason" label="Reason" required error={errors.reason}>
        <Textarea
          id="move-reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={300}
          rows={2}
        />
      </Field>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {mutation.isPending ? "Moving…" : "Move stock"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** INV-02: the stock locations of the acting branch, and moving stock between them. */
export function LocationsManager() {
  const { can, activeBranch } = useSession();
  const [status, setStatus] = useState<"active" | "all">("active");
  const locations = useLocations(activeBranch?.id ?? null, status);
  const active = useLocations(activeBranch?.id ?? null, "active");
  const mutation = useInventoryMutation();
  const [editing, setEditing] = useState<LocationDto | "new" | null>(null);
  const [moving, setMoving] = useState(false);
  const [confirming, setConfirming] = useState<LocationDto | null>(null);
  const canManage = can("location.manage");
  const deactivating = confirming?.isActive ?? false;

  return (
    <>
      <PageHeader
        title="Locations"
        description={
          activeBranch
            ? `Where stock is kept in ${activeBranch.code} · ${activeBranch.name}.`
            : "Where stock is kept."
        }
        primaryAction={
          can("stock.move") ? (
            <Button onClick={() => setMoving(true)} disabled={(active.data ?? []).length < 2}>
              <ArrowRightLeft aria-hidden />
              Move stock
            </Button>
          ) : undefined
        }
        actions={
          canManage
            ? [{ label: "Add location", icon: Plus, onSelect: () => setEditing("new") }]
            : []
        }
      />
      {locations.isError ? (
        <ErrorState error={locations.error} onRetry={() => void locations.refetch()} />
      ) : locations.isPending ? (
        <PageSkeleton rows={3} />
      ) : (
        <div className="flex flex-col gap-3">
          <div className="w-full sm:w-44">
            <SelectControl
              id="locations-status"
              value={status}
              onChange={(next) => setStatus(next as "active" | "all")}
              placeholder="Status"
              ariaLabel="Status"
              options={[
                { value: "active", label: "Active" },
                { value: "all", label: "All" },
              ]}
            />
          </div>
          {locations.data.length === 0 ? (
            <div className="rounded-lg border">
              <EmptyState
                icon={MapPin}
                title="No locations"
                description="Every branch starts with a shop floor, a back room and a damaged-goods shelf."
              />
            </div>
          ) : (
            <ul
              className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3"
              aria-label="Locations"
            >
              {locations.data.map((location) => (
                <li
                  key={location.id}
                  className="flex items-start gap-3 rounded-lg border bg-card p-4"
                >
                  <MapPin className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{location.name}</span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {location.code}
                      </span>
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {LOCATION_TYPE_LABELS[location.type]}
                    </span>
                    <span className="flex flex-wrap gap-1">
                      {location.isDefault ? (
                        <Badge tone="primary">
                          <Star aria-hidden />
                          Default
                        </Badge>
                      ) : null}
                      <Badge tone={location.isSellable ? "success" : "outline"}>
                        {location.isSellable ? "Sellable" : "Not sold from"}
                      </Badge>
                      {location.isActive ? null : <StatusBadge status="inactive" />}
                    </span>
                  </div>
                  {canManage ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Actions for ${location.name}`}
                        >
                          <MoreHorizontal aria-hidden />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setEditing(location)}>
                          <Pencil aria-hidden />
                          Edit
                        </DropdownMenuItem>
                        {location.isActive && location.isSellable && !location.isDefault ? (
                          <DropdownMenuItem
                            onSelect={() =>
                              mutation.mutate(
                                {
                                  method: "patch",
                                  path: `/locations/${location.id}`,
                                  body: { isDefault: true, ifUnmodifiedSince: location.updatedAt },
                                },
                                {
                                  onSuccess: () => toast.success("Default location changed"),
                                  onError: (error) => toast.error(errorMessage(error)),
                                },
                              )
                            }
                          >
                            <Star aria-hidden />
                            Make default
                          </DropdownMenuItem>
                        ) : null}
                        {location.isDefault ? null : (
                          <DropdownMenuItem
                            destructive={location.isActive}
                            onSelect={() => setConfirming(location)}
                          >
                            {location.isActive ? <Ban aria-hidden /> : <RotateCcw aria-hidden />}
                            {location.isActive ? "Deactivate" : "Reactivate"}
                          </DropdownMenuItem>
                        )}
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
            <LocationForm
              key={editing === "new" ? "new" : editing.id}
              location={editing === "new" ? null : editing}
              onClose={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <Dialog open={moving} onOpenChange={setMoving}>
        <DialogContent className="md:max-w-2xl">
          {moving ? (
            <MoveStockForm locations={active.data ?? []} onClose={() => setMoving(false)} />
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
            ? "Stock can no longer be kept here. A location that still holds stock cannot be deactivated; move it first."
            : "Stock can be kept here again."
        }
        confirmLabel={deactivating ? "Deactivate location" : "Reactivate location"}
        destructive={deactivating}
        requireReason={deactivating}
        pending={mutation.isPending}
        onConfirm={(reason) => {
          if (!confirming) return;
          mutation.mutate(
            {
              method: "post",
              path: `/locations/${confirming.id}/${deactivating ? "deactivate" : "activate"}`,
              body: deactivating ? { reason } : undefined,
            },
            {
              onSuccess: () => {
                toast.success(deactivating ? "Location deactivated" : "Location reactivated");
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
