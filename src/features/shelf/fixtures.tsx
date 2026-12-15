"use client";

import {
  FIXTURE_KIND_LABELS,
  FIXTURE_KINDS,
  uuidv7,
  type FixtureDto,
  type FixtureKind,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { ClipboardList, LayoutGrid, PackageSearch, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { describedBy, Field } from "@/components/form/field";
import { PageHeader, type HeaderAction } from "@/components/page-header";
import { EmptyState } from "@/components/states";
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
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { useLocations } from "@/features/inventory/api";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDateTime } from "@/lib/format";
import { PLANOGRAM, SHELF_REPORT, shelfKeys, UNPLACED, useShelfMutation } from "./api";
import {
  emptyFixture,
  fixtureFields,
  fixtureFormOf,
  fixtureProblems,
  fixtureShape,
  type FixtureForm,
} from "./planogram-model";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

/** CAT-17 (D-186): the branch's shelving — gondolas, chillers, end caps — and their layouts. */

const KIND_OPTIONS = FIXTURE_KINDS.map((kind) => ({
  value: kind,
  label: FIXTURE_KIND_LABELS[kind],
}));

export function FixtureStatusBadge({ fixture }: { fixture: Pick<FixtureDto, "isActive"> }) {
  return fixture.isActive ? null : <Badge tone="neutral">Not in use</Badge>;
}

const columns: ColumnDef<FixtureDto>[] = [
  {
    id: "code",
    header: "Code",
    cell: ({ row }) => <span className="font-mono whitespace-nowrap">{row.original.code}</span>,
    meta: { label: "Code", sortField: "code", csv: (fixture) => fixture.code },
  },
  {
    id: "name",
    header: "Fixture",
    cell: ({ row }) => (
      <span className="flex flex-wrap items-center gap-2">
        {row.original.name}
        <FixtureStatusBadge fixture={row.original} />
      </span>
    ),
    meta: { label: "Fixture", sortField: "name", csv: (fixture) => fixture.name },
  },
  {
    id: "kind",
    header: "Kind",
    cell: ({ row }) => FIXTURE_KIND_LABELS[row.original.kind],
    meta: { label: "Kind", csv: (fixture) => FIXTURE_KIND_LABELS[fixture.kind] },
  },
  {
    id: "aisle",
    header: "Aisle",
    cell: ({ row }) => row.original.aisle ?? "—",
    meta: { label: "Aisle", sortField: "aisle", csv: (fixture) => fixture.aisle ?? "" },
  },
  {
    id: "size",
    header: "Size",
    cell: ({ row }) => `${row.original.bays} × ${row.original.shelvesPerBay}`,
    meta: {
      label: "Bays × shelves",
      lowPriority: true,
      csv: (fixture) => `${fixture.bays}x${fixture.shelvesPerBay}`,
    },
  },
  {
    id: "items",
    header: "Items placed",
    cell: ({ row }) => row.original.positionCount,
    meta: {
      label: "Items placed",
      align: "right",
      csv: (fixture) => String(fixture.positionCount),
    },
  },
  {
    id: "updatedAt",
    header: "Changed",
    cell: ({ row }) => formatDateTime(row.original.updatedAt),
    meta: {
      label: "Changed",
      sortField: "updatedAt",
      lowPriority: true,
      csv: (fixture) => fixture.updatedAt,
    },
  },
];

/** Add a fixture, or change one (`fixture` given). */
export function FixtureDialog({
  fixture,
  open,
  onOpenChange,
  onSaved,
}: {
  fixture?: FixtureDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: (fixture: FixtureDto) => void;
}) {
  const { activeBranch } = useSession();
  const branchId = fixture?.branch.id ?? activeBranch?.id ?? null;
  const locations = useLocations(branchId);
  const save = useShelfMutation<FixtureDto>();
  const [id, setId] = useState(uuidv7);
  const [form, setForm] = useState<FixtureForm>(() =>
    fixture ? fixtureFormOf(fixture) : emptyFixture,
  );
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const set = (patch: Partial<FixtureForm>) => setForm((current) => ({ ...current, ...patch }));
  const close = (next: boolean) => {
    if (!next) {
      setForm(fixture ? fixtureFormOf(fixture) : emptyFixture);
      setProblems({});
      setFailure(null);
      setId(uuidv7());
    }
    onOpenChange(next);
  };
  const submit = async () => {
    const found = fixtureProblems(form);
    setProblems(found);
    setFailure(null);
    if (Object.keys(found).length > 0 || !branchId) return;
    try {
      const saved = await save.mutateAsync(
        fixture
          ? {
              method: "patch",
              path: `/planogram/fixtures/${fixture.id}`,
              body: fixtureFields(form),
            }
          : {
              method: "post",
              path: "/planogram/fixtures",
              body: { id, branchId, ...fixtureFields(form) },
            },
      );
      toast.success(fixture ? `${saved.code} saved` : `${saved.code} added`);
      close(false);
      onSaved?.(saved);
    } catch (caught) {
      setFailure(errorMessage(caught));
    }
  };
  const sellable = (locations.data ?? []).filter((location) => location.isSellable);
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{fixture ? `Change ${fixture.code}` : "New fixture"}</DialogTitle>
            <DialogDescription>
              A shelf unit in the shop. Bays run left to right; shelves count from the bottom.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="fixture-code"
              label="Code"
              required
              error={problems.code}
              hint="As signed, e.g. A-03"
            >
              <Input
                {...describedBy("fixture-code", problems.code)}
                value={form.code}
                onChange={(event) => set({ code: event.target.value.toUpperCase() })}
                autoCapitalize="characters"
              />
            </Field>
            <Field id="fixture-name" label="Name" required error={problems.name}>
              <Input
                {...describedBy("fixture-name", problems.name)}
                value={form.name}
                onChange={(event) => set({ name: event.target.value })}
                placeholder="e.g. Rice and flour"
              />
            </Field>
            <Field id="fixture-kind" label="Kind">
              <SelectControl
                id="fixture-kind"
                value={form.kind}
                onChange={(kind) => set({ kind: kind as FixtureKind })}
                options={KIND_OPTIONS}
                placeholder="Kind"
              />
            </Field>
            <Field
              id="fixture-aisle"
              label="Aisle"
              hint="Leave empty for a fixture outside the aisles"
            >
              <Input
                {...describedBy("fixture-aisle")}
                value={form.aisle}
                onChange={(event) => set({ aisle: event.target.value })}
              />
            </Field>
            <Field id="fixture-bays" label="Bays" required error={problems.bays}>
              <Input
                {...describedBy("fixture-bays", problems.bays)}
                inputMode="numeric"
                value={form.bays}
                onChange={(event) => set({ bays: event.target.value })}
              />
            </Field>
            <Field
              id="fixture-shelves"
              label="Shelves in each bay"
              required
              error={problems.shelvesPerBay}
            >
              <Input
                {...describedBy("fixture-shelves", problems.shelvesPerBay)}
                inputMode="numeric"
                value={form.shelvesPerBay}
                onChange={(event) => set({ shelvesPerBay: event.target.value })}
              />
            </Field>
            <Field
              id="fixture-location"
              label="Stock location"
              className="sm:col-span-2"
              hint="Where the goods on this fixture are counted"
            >
              <WithQuickCreate
                entity="location"
                onCreated={(created) => {
                  const locationId = created.id;
                  set({ locationId });
                }}
              >
                <SelectControl
                  id="fixture-location"
                  value={form.locationId}
                  onChange={(locationId) => set({ locationId })}
                  options={sellable.map((location) => ({
                    value: location.id,
                    label: `${location.code} · ${location.name}`,
                  }))}
                  placeholder={locations.isPending ? "Loading…" : "None"}
                  noneLabel="None"
                />
              </WithQuickCreate>
            </Field>
            <Field id="fixture-notes" label="Notes" className="sm:col-span-2">
              <Textarea
                {...describedBy("fixture-notes")}
                value={form.notes}
                onChange={(event) => set({ notes: event.target.value })}
              />
            </Field>
          </div>
          {failure ? (
            <p role="alert" className="text-sm text-destructive-strong">
              {failure}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => close(false)} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {fixture ? "Save" : "Add fixture"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function FixturesList() {
  const router = useRouter();
  const { can } = useSession();
  const [adding, setAdding] = useState(false);
  const screen = useListScreen<FixtureDto>({
    screen: "inventory.planogram",
    path: "/planogram/fixtures",
    queryKey: (query) => [...shelfKeys.fixtures, "list", query],
    sort: "code",
    filters: { kind: "", status: "active" },
  });
  const { state, update } = screen;
  const add = can("planogram.manage") ? (
    <Button onClick={() => setAdding(true)}>
      <Plus aria-hidden />
      New fixture
    </Button>
  ) : null;
  const actions: HeaderAction[] = can("stock.view")
    ? [
        { label: "Shelf report", icon: ClipboardList, onSelect: () => router.push(SHELF_REPORT) },
        { label: "Not on a shelf", icon: PackageSearch, onSelect: () => router.push(UNPLACED) },
      ]
    : [];
  return (
    <>
      <PageHeader
        title="Planogram"
        description="Where every item sits on the shop floor: fixture, bay, shelf and position, and how much each shelf holds."
        primaryAction={add}
        actions={actions}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(fixture) => fixture.id}
        onOpen={(fixture) => router.push(`${PLANOGRAM}/${fixture.id}`)}
        caption="Fixtures"
        exportName="fixtures"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search code, name or aisle",
            }}
            filters={[
              {
                key: "kind",
                label: "Kind",
                value: state.filters.kind ?? "",
                options: [{ value: "", label: "Any kind" }, ...KIND_OPTIONS],
                onChange: (kind) => update({ kind }),
              },
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "active",
                options: [
                  { value: "active", label: "In use" },
                  { value: "inactive", label: "Not in use" },
                  { value: "all", label: "Any status" },
                ],
                onChange: (status) => update({ status }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(fixture) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono">{fixture.code}</span>
              <FixtureStatusBadge fixture={fixture} />
            </div>
            <span>{fixture.name}</span>
            <span className="text-sm text-muted-foreground">
              {FIXTURE_KIND_LABELS[fixture.kind]} · {fixtureShape(fixture)} ·{" "}
              {fixture.positionCount} item{fixture.positionCount === 1 ? "" : "s"}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={LayoutGrid}
            title={screen.filtered ? "No fixtures match" : "No fixtures yet"}
            description={
              screen.filtered
                ? "Try another kind or status, or clear the filters."
                : "Add the shop's gondolas, chillers and end caps, then place items on their shelves."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
      {adding ? (
        <FixtureDialog
          open
          onOpenChange={setAdding}
          onSaved={(fixture) => router.push(`${PLANOGRAM}/${fixture.id}`)}
        />
      ) : null}
    </>
  );
}
