"use client";

import {
  binCodeSchema,
  formatQty,
  MAX_GENERATED_BINS,
  milliQty,
  uuidv7,
  type BinDto,
  type BinLabelDto,
  type GenerateBinsResultDto,
  type MilliQty,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Grid3x3, LayoutGrid, Plus, Printer } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { BarcodeSvg } from "@/components/barcode-svg";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { PrintRoot } from "@/components/print-root";
import { QtyInput } from "@/components/qty-input";
import { EmptyState } from "@/components/states";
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
import { Input } from "@/components/ui/input";
import { useSession } from "@/features/auth/session";
import { useLocations } from "@/features/inventory/api";
import { binLabelsText, MAX_BIN_LABELS } from "./bin-labels-text";
import { fetchFirstRows } from "@/lib/fetch-rows";
import { errorMessage } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import {
  binFillBp,
  binPlace,
  layoutBody,
  layoutPreview,
  useWarehouseMutation,
  warehouseKeys,
} from "./api";
import { WarehouseNav } from "./nav";

/** "12 / 40" with the share full, or "12 (no limit)". */
export function BinFill({ bin }: { bin: Pick<BinDto, "capacityMilli" | "usedMilli"> }) {
  const fill = binFillBp(bin);
  if (fill === null)
    return (
      <span className="tabular-nums">
        {formatQty(milliQty(bin.usedMilli))}{" "}
        <span className="text-muted-foreground">(no limit)</span>
      </span>
    );
  return (
    <span className="flex items-center gap-2 tabular-nums">
      <span>
        {formatQty(milliQty(bin.usedMilli))} / {formatQty(milliQty(bin.capacityMilli ?? 0))}
      </span>
      <Badge tone={fill >= 10_000 ? "destructive" : fill >= 8_000 ? "warning" : "neutral"}>
        {Math.floor(fill / 100)}%
      </Badge>
    </span>
  );
}

export function LocationSelect({
  id,
  value,
  onChange,
  invalid,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
}) {
  const { activeBranch } = useSession();
  const locations = useLocations(activeBranch?.id ?? null);
  return (
    <SelectControl
      id={id}
      value={value}
      onChange={onChange}
      invalid={invalid}
      placeholder={locations.isPending ? "Loading…" : "Choose the location"}
      options={(locations.data ?? [])
        .filter((location) => location.type !== "quarantine")
        .map((location) => ({ value: location.id, label: `${location.code} · ${location.name}` }))}
    />
  );
}

/** WMS-02: one bin, coded as it is labelled. */
function AddBinForm({ onDone }: { onDone: () => void }) {
  const mutation = useWarehouseMutation<BinDto>();
  const [id] = useState(() => uuidv7());
  const [locationId, setLocationId] = useState("");
  const [code, setCode] = useState("");
  const [zone, setZone] = useState("");
  const [capacity, setCapacity] = useState<MilliQty | null>(null);
  const [pickable, setPickable] = useState(true);
  const [tried, setTried] = useState(false);
  const codeCheck = binCodeSchema.safeParse(code);
  const problems: Record<string, string> = {};
  if (!locationId) problems.location = "Choose the location";
  if (!codeCheck.success) problems.code = codeCheck.error.issues[0]?.message ?? "Check the code";
  if (!/^[A-Za-z0-9]{1,6}$/.test(zone.trim())) problems.zone = "1–6 letters or digits";
  const shown = (key: string) => (tried ? problems[key] : undefined);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length > 0 || !codeCheck.success) return;
        mutation.mutate(
          {
            method: "post",
            path: "/bins",
            body: {
              id,
              locationId,
              code: codeCheck.data,
              zone: zone.trim().toUpperCase(),
              capacityMilli: capacity,
              isPickable: pickable,
            },
          },
          {
            onSuccess: () => {
              toast.success(`Bin ${codeCheck.data} added`);
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Add a bin</DialogTitle>
        <DialogDescription>
          A shelf space with a code label. Stock in the location but in no bin waits at the dock.
        </DialogDescription>
      </DialogHeader>
      <Field id="bin-location" label="Location" required error={shown("location")}>
        <LocationSelect
          id="bin-location"
          value={locationId}
          onChange={setLocationId}
          invalid={Boolean(shown("location"))}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          id="bin-code"
          label="Code"
          hint="As printed, e.g. A-01-02-3"
          required
          error={shown("code")}
        >
          <Input
            id="bin-code"
            autoCapitalize="characters"
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
        </Field>
        <Field id="bin-zone" label="Zone" required error={shown("zone")}>
          <Input
            id="bin-zone"
            autoCapitalize="characters"
            maxLength={6}
            value={zone}
            onChange={(event) => setZone(event.target.value)}
          />
        </Field>
      </div>
      <Field id="bin-capacity" label="Holds at most (optional)" hint="Units; empty for no limit">
        <QtyInput
          id="bin-capacity"
          value={capacity}
          onChange={setCapacity}
          unit="units"
          allowsFraction={false}
        />
      </Field>
      <SwitchRow
        id="bin-pickable"
        label="Pickers take from it"
        description="Off for overflow or reserve bins."
        checked={pickable}
        onCheckedChange={setPickable}
      />
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Add bin
        </Button>
      </DialogFooter>
    </form>
  );
}

/** WMS-02: lays out a whole zone as ZONE-AA-RR-S bins in one go. */
function LayoutForm({ onDone }: { onDone: () => void }) {
  const mutation = useWarehouseMutation<GenerateBinsResultDto>();
  const [locationId, setLocationId] = useState("");
  const [zone, setZone] = useState("");
  const [aisles, setAisles] = useState<[string, string]>(["1", "2"]);
  const [racks, setRacks] = useState<[string, string]>(["1", "4"]);
  const [shelves, setShelves] = useState<[string, string]>(["1", "3"]);
  const [capacity, setCapacity] = useState<MilliQty | null>(null);
  const [pickable, setPickable] = useState(true);
  const [tried, setTried] = useState(false);
  const body = layoutBody({
    locationId,
    zone,
    aisles,
    racks,
    shelves,
    capacityMilli: capacity,
    isPickable: pickable,
  });
  const preview = body ? layoutPreview(body) : null;
  const tooMany = preview !== null && preview.count > MAX_GENERATED_BINS;
  const problem = !locationId
    ? "Choose the location"
    : !/^[A-Za-z0-9]{1,6}$/.test(zone.trim())
      ? "Give the zone 1–6 letters or digits"
      : !preview
        ? "Each range runs from 1 to 99, the first number not after the second"
        : tooMany
          ? `At most ${MAX_GENERATED_BINS} bins at a time`
          : null;
  const rangeField = (
    key: string,
    label: string,
    value: [string, string],
    set: (next: [string, string]) => void,
  ) => (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="flex items-center gap-2">
        <Input
          aria-label={`${label} from`}
          inputMode="numeric"
          className="w-20"
          value={value[0]}
          onChange={(event) => set([event.target.value, value[1]])}
          id={`layout-${key}-from`}
        />
        <span className="text-sm text-muted-foreground">to</span>
        <Input
          aria-label={`${label} to`}
          inputMode="numeric"
          className="w-20"
          value={value[1]}
          onChange={(event) => set([value[0], event.target.value])}
          id={`layout-${key}-to`}
        />
      </div>
    </fieldset>
  );
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (problem || !body) return;
        mutation.mutate(
          { method: "post", path: "/bins/generate", body },
          {
            onSuccess: (result) => {
              toast.success(
                `${result.created.length} bin${result.created.length === 1 ? "" : "s"} made` +
                  (result.skippedCodes.length > 0
                    ? `; ${result.skippedCodes.length} already existed`
                    : ""),
              );
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Lay out a zone</DialogTitle>
        <DialogDescription>
          Every aisle, rack and shelf in the ranges becomes a bin coded zone-aisle-rack-shelf. Codes
          that exist already are left as they are.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="layout-location" label="Location" required>
          <LocationSelect id="layout-location" value={locationId} onChange={setLocationId} />
        </Field>
        <Field id="layout-zone" label="Zone" required hint="e.g. A, COLD, B2">
          <Input
            id="layout-zone"
            autoCapitalize="characters"
            maxLength={6}
            value={zone}
            onChange={(event) => setZone(event.target.value)}
          />
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {rangeField("aisles", "Aisles", aisles, setAisles)}
        {rangeField("racks", "Racks", racks, setRacks)}
        {rangeField("shelves", "Shelves", shelves, setShelves)}
      </div>
      <Field id="layout-capacity" label="Each bin holds at most (optional)" hint="Units">
        <QtyInput
          id="layout-capacity"
          value={capacity}
          onChange={setCapacity}
          unit="units"
          allowsFraction={false}
        />
      </Field>
      <SwitchRow
        id="layout-pickable"
        label="Pickers take from them"
        checked={pickable}
        onCheckedChange={setPickable}
      />
      <p role="status" className="rounded-md bg-muted px-3 py-2 text-sm">
        {preview
          ? `${preview.count} bin${preview.count === 1 ? "" : "s"}: ${preview.first} … ${preview.last}`
          : "Fill in the zone and ranges to see the bins."}
      </p>
      <FormError
        message={(tried ? problem : null) ?? (mutation.error ? errorMessage(mutation.error) : null)}
      />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Make the bins
        </Button>
      </DialogFooter>
    </form>
  );
}

/** A4 sheet of 3 × 7 bin labels: the code large, its barcode (Code 128) and where it is. */
export function BinLabelSheet({ labels }: { labels: readonly BinLabelDto[] }) {
  return (
    <div className="grid grid-cols-[repeat(3,63.5mm)] auto-rows-[38.1mm] gap-x-[2.5mm]">
      {labels.map((label) => (
        <div
          key={label.binId}
          className="flex h-[38.1mm] w-[63.5mm] flex-col justify-between overflow-hidden p-[2mm] text-ink"
        >
          <span className="font-mono text-[16pt] leading-none font-bold">{label.code}</span>
          <BarcodeSvg code={label.barcode} className="h-[12mm]" showText={false} />
          <span className="text-[7pt] leading-tight">
            {label.branchCode} · {label.locationCode} · {label.path}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Prints labels for the bins the filters show, MAX_BIN_LABELS at a time. */
function PrintLabels({ query, onDone }: { query: Record<string, unknown>; onDone: () => void }) {
  const [labels, setLabels] = useState<BinLabelDto[] | null>(null);
  const [matched, setMatched] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    setBusy(true);
    setError(null);
    try {
      // Only as many bins as one print takes; the total says what was left out.
      const { rows: bins, total } = await fetchFirstRows<BinDto>(
        "/bins",
        query as Record<string, string>,
        MAX_BIN_LABELS,
      );
      if (bins.length === 0) {
        setError("No bins match the filters");
        return;
      }
      setMatched(total);
      const ids = bins.map((bin) => bin.id);
      setLabels(await api.post<BinLabelDto[]>("/bins/labels", { binIds: ids }));
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Print bin labels</DialogTitle>
        <DialogDescription>
          Labels for the bins the list shows now, on an A4 sheet of 3 × 7 (63.5 × 38.1 mm). Scan the
          barcode at put-away and picking.
        </DialogDescription>
      </DialogHeader>
      {labels ? (
        <p role="status" className="text-sm">
          {binLabelsText(labels.length, matched)}
        </p>
      ) : null}
      <FormError message={error} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Close
        </Button>
        {labels ? (
          <Button onClick={() => window.print()}>
            <Printer aria-hidden />
            Print
          </Button>
        ) : (
          <Button onClick={() => void load()} disabled={busy} aria-busy={busy}>
            Prepare labels
          </Button>
        )}
      </DialogFooter>
      {labels ? (
        <PrintRoot page="A4" margin="15mm 7mm">
          <BinLabelSheet labels={labels} />
        </PrintRoot>
      ) : null}
    </div>
  );
}

/** WMS-02: the active branch's bins — where they are, how full, what they hold. */
export function BinsScreen() {
  const { can, activeBranch } = useSession();
  const router = useRouter();
  const [dialog, setDialog] = useState<"add" | "layout" | "labels" | null>(null);
  const screen = useListScreen<BinDto>({
    screen: "warehouse.bins",
    path: "/bins",
    queryKey: (query) => warehouseKeys.bins({ ...query, branch: activeBranch?.id ?? null }),
    sort: "sortOrder",
    filters: { locationId: "", zone: "", status: "active", occupied: "" },
  });
  const { state, update } = screen;
  const locations = useLocations(activeBranch?.id ?? null);
  const manage = can("bin.manage");
  const columns: ColumnDef<BinDto>[] = [
    {
      id: "code",
      header: "Bin",
      cell: ({ row }) => (
        <Link
          href={`/warehouse/bins/${row.original.id}`}
          className="font-mono font-medium hover:underline"
        >
          {row.original.code}
        </Link>
      ),
      meta: { label: "Bin", sortField: "code", csv: (bin) => bin.code },
    },
    {
      id: "place",
      header: "Where",
      cell: ({ row }) => (
        <span className="flex flex-col">
          <span>{binPlace(row.original)}</span>
          <span className="text-xs text-muted-foreground">{row.original.location.name}</span>
        </span>
      ),
      meta: {
        label: "Where",
        sortField: "zone",
        csv: (bin) => `${binPlace(bin)} · ${bin.location.name}`,
      },
    },
    {
      id: "fill",
      header: "Holds",
      cell: ({ row }) => <BinFill bin={row.original} />,
      meta: { label: "Holds", csv: (bin) => `${bin.usedMilli / 1000}` },
    },
    {
      id: "products",
      header: "Products",
      cell: ({ row }) => row.original.productCount,
      meta: {
        label: "Products",
        align: "right",
        lowPriority: true,
        csv: (bin) => bin.productCount,
      },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => (
        <span className="flex flex-wrap gap-1">
          <StatusBadge status={row.original.isActive ? "active" : "inactive"} />
          {row.original.isPickable ? null : <Badge tone="neutral">Reserve</Badge>}
        </span>
      ),
      meta: { label: "Status", lowPriority: true },
    },
  ];
  return (
    <>
      <PageHeader
        title="Warehouse"
        description="Bins split each location's stock into labelled shelf places; put-away fills them and pickers take from them."
        primaryAction={
          manage ? (
            <Button onClick={() => setDialog("add")}>
              <Plus aria-hidden />
              Add bin
            </Button>
          ) : undefined
        }
        actions={[
          ...(manage
            ? [{ label: "Lay out a zone", icon: LayoutGrid, onSelect: () => setDialog("layout") }]
            : []),
          { label: "Print labels", icon: Printer, onSelect: () => setDialog("labels") },
        ]}
      />
      <WarehouseNav />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(bin) => bin.id}
        onOpen={(bin) => router.push(`/warehouse/bins/${bin.id}`)}
        caption="Bins"
        exportName="bins"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Bin code",
            }}
            filters={[
              {
                key: "locationId",
                label: "Location",
                value: state.filters.locationId || "any",
                options: [
                  { value: "any", label: "Every location" },
                  ...(locations.data ?? []).map((location) => ({
                    value: location.id,
                    label: location.name,
                  })),
                ],
                onChange: (value) => update({ locationId: value === "any" ? "" : value }),
              },
              {
                key: "occupied",
                label: "Stock",
                value: state.filters.occupied || "any",
                options: [
                  { value: "any", label: "Full or empty" },
                  { value: "true", label: "Holding stock" },
                  { value: "false", label: "Empty" },
                ],
                onChange: (value) => update({ occupied: value === "any" ? "" : value }),
              },
              {
                key: "status",
                label: "Status",
                value: state.filters.status || "active",
                options: [
                  { value: "active", label: "In use" },
                  { value: "inactive", label: "Out of use" },
                  { value: "all", label: "All" },
                ],
                onChange: (value) => update({ status: value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(bin) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{bin.code}</span>
              <StatusBadge status={bin.isActive ? "active" : "inactive"} />
            </div>
            <span className="text-sm text-muted-foreground">
              {binPlace(bin)} · {bin.location.name}
            </span>
            <span className="text-sm">
              <BinFill bin={bin} />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Grid3x3}
            title="No bins"
            description={
              manage
                ? "Lay out a zone to make its bins in one go, then print their labels."
                : "Bins appear here once the warehouse is laid out."
            }
            action={
              manage ? (
                <Button onClick={() => setDialog("layout")}>
                  <LayoutGrid aria-hidden />
                  Lay out a zone
                </Button>
              ) : undefined
            }
          />
        }
      />
      <Dialog open={dialog !== null} onOpenChange={(open) => (open ? null : setDialog(null))}>
        <DialogContent>
          {dialog === "add" ? <AddBinForm onDone={() => setDialog(null)} /> : null}
          {dialog === "layout" ? <LayoutForm onDone={() => setDialog(null)} /> : null}
          {dialog === "labels" ? (
            <PrintLabels
              query={{
                ...(activeBranch ? { branchId: activeBranch.id } : {}),
                ...(state.filters.locationId ? { locationId: state.filters.locationId } : {}),
                ...(state.filters.occupied ? { occupied: state.filters.occupied } : {}),
                status: state.filters.status || "active",
                ...(state.q ? { q: state.q } : {}),
                sort: "sortOrder",
              }}
              onDone={() => setDialog(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
