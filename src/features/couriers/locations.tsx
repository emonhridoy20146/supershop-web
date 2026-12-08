"use client";

import {
  BD_DISTRICTS,
  COURIER_LOCATION_LEVEL_LABELS,
  COURIER_LOCATION_LEVELS,
  COURIER_LOCATION_NEEDS,
  COURIER_PROVIDER_LABELS,
  COURIER_PROVIDERS,
  type CourierLocationDto,
  type CourierLocationLevel,
  type CourierLocationMapDto,
  type CourierProvider,
  type GeocodedAddressDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { FileUp, MapPin, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type KeyboardEvent } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState } from "@/components/states";
import { Alert } from "@/components/ui/alert";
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
import { Skeleton } from "@/components/ui/misc";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import {
  courierKeys,
  useCourierLocationOptions,
  useLocationGaps,
  useLocationMutation,
} from "./api";
import {
  EMPTY_MAP,
  formFromMap,
  GAP_DAY_CHOICES,
  geocodedNote,
  geocodedText,
  geocodeProblem,
  importProblem,
  levelsText,
  LOCATIONS_PATH,
  locationsHref,
  mapBody,
  mapProblems,
  needsText,
  placeText,
  readLocationFile,
  withGeocoded,
  withLocation,
  type MapForm,
  type MapProblems,
} from "./locations-model";

/** The first courier that addresses parcels by its own ids. */
const DEFAULT_COURIER: CourierProvider =
  COURIER_PROVIDERS.find((courier) => COURIER_LOCATION_NEEDS[courier].length > 0) ?? "pathao";

const COURIER_OPTIONS = COURIER_PROVIDERS.map((courier) => ({
  value: courier,
  label: COURIER_PROVIDER_LABELS[courier],
}));

const DISTRICT_OPTIONS = [...BD_DISTRICTS]
  .sort((a, b) => a.localeCompare(b))
  .map((district) => ({ value: district, label: district }));

const LEVEL_OPTIONS = [
  { value: "", label: "Every level" },
  ...COURIER_LOCATION_LEVELS.map((level) => ({
    value: level,
    label: COURIER_LOCATION_LEVEL_LABELS[level],
  })),
];

export const courierOf = (value: string | undefined): CourierProvider =>
  COURIER_PROVIDERS.find((courier) => courier === value) ?? DEFAULT_COURIER;

const VIEWS = [
  { path: LOCATIONS_PATH, label: "Mappings" },
  { path: `${LOCATIONS_PATH}/gaps`, label: "Places not mapped" },
  { path: `${LOCATIONS_PATH}/list`, label: "Courier's list" },
] as const;

/** The page's header, the courier's needs and the three views, kept on the chosen courier. */
function LocationsHeader({
  courier,
  view,
  primaryAction,
  actions,
}: {
  courier: CourierProvider;
  view: (typeof VIEWS)[number]["path"];
  primaryAction?: React.ReactNode;
  actions?: React.ComponentProps<typeof PageHeader>["actions"];
}) {
  return (
    <>
      <PageHeader
        title="Courier locations"
        description="Couriers address parcels by their own city, zone and area ids. Map our districts, upazilas and areas to each courier's list once; every booking then uses the mapping."
        primaryAction={primaryAction}
        actions={actions}
      />
      <nav aria-label="Courier location views" className="mb-4 flex flex-wrap gap-2">
        {VIEWS.map((entry) => (
          <Button
            key={entry.path}
            asChild
            size="sm"
            variant={entry.path === view ? "secondary" : "ghost"}
          >
            <Link
              href={`${entry.path}?courier=${courier}`}
              aria-current={entry.path === view ? "page" : undefined}
            >
              {entry.label}
            </Link>
          </Button>
        ))}
      </nav>
      <p className="mb-4 text-sm text-muted-foreground">
        {COURIER_PROVIDER_LABELS[courier]}: {needsText(courier)}
      </p>
    </>
  );
}

function LocationRef({ value }: { value: { name: string; id: string; isActive: boolean } | null }) {
  if (!value) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span>{value.name}</span>
      <span className="font-mono text-xs text-muted-foreground">{value.id}</span>
      {value.isActive ? null : <Badge tone="warning">No longer on the courier&apos;s list</Badge>}
    </span>
  );
}

// Mappings ----------------------------------------------------------------------------------------

/** INT-14 (D-215): our places mapped to a courier's ids. */
export function LocationMappings({
  prefill,
}: {
  prefill: { district?: string; upazila?: string; area?: string };
}) {
  const router = useRouter();
  const { can } = useSession();
  const manage = can("integration.manage");
  const screen = useListScreen<CourierLocationMapDto>({
    screen: "couriers.location-maps",
    path: "/couriers/location-maps",
    queryKey: (query) => [...courierKeys.maps, "list", query],
    sort: "district",
    filters: { courier: DEFAULT_COURIER },
  });
  const { state, update } = screen;
  const courier = courierOf(state.filters.courier);
  const [editing, setEditing] = useState<{ form: MapForm; title: string } | null>(() =>
    manage && prefill.district
      ? {
          title: "Map a place",
          form: {
            ...EMPTY_MAP,
            district: prefill.district,
            upazila: prefill.upazila ?? "",
            area: prefill.area ?? "",
          },
        }
      : null,
  );
  const [removing, setRemoving] = useState<CourierLocationMapDto | null>(null);
  const { remove } = useLocationMutation();
  const closeEditor = () => {
    setEditing(null);
    if (prefill.district) router.replace(locationsHref(courier));
  };
  const add = manage ? (
    <Button onClick={() => setEditing({ title: "Map a place", form: EMPTY_MAP })}>
      <Plus aria-hidden />
      Map a place
    </Button>
  ) : undefined;
  const columns: ColumnDef<CourierLocationMapDto>[] = [
    {
      id: "district",
      header: "Our place",
      meta: { label: "Our place", sortField: "district", csv: (row) => placeText(row) },
      cell: ({ row }) => <span className="font-medium">{placeText(row.original)}</span>,
    },
    {
      id: "city",
      header: "City",
      meta: { label: "City", csv: (row) => row.city?.name ?? "" },
      cell: ({ row }) => <LocationRef value={row.original.city} />,
    },
    {
      id: "zone",
      header: "Zone",
      meta: { label: "Zone", csv: (row) => row.zone?.name ?? "" },
      cell: ({ row }) => <LocationRef value={row.original.zone} />,
    },
    {
      id: "area",
      header: "Area",
      meta: { label: "Area", csv: (row) => row.courierArea?.name ?? "" },
      cell: ({ row }) => <LocationRef value={row.original.courierArea} />,
    },
    {
      id: "updatedAt",
      header: "Changed",
      meta: { label: "Changed", sortField: "updatedAt", lowPriority: true },
      cell: ({ row }) => formatDateTime(row.original.updatedAt),
    },
    ...(manage
      ? [
          {
            id: "actions",
            header: () => <span className="sr-only">Actions</span>,
            enableHiding: false,
            cell: ({ row }: { row: { original: CourierLocationMapDto } }) => (
              <MapRowActions
                map={row.original}
                onEdit={() =>
                  setEditing({ title: "Change the mapping", form: formFromMap(row.original) })
                }
                onRemove={() => setRemoving(row.original)}
              />
            ),
          },
        ]
      : []),
  ];
  return (
    <>
      <LocationsHeader courier={courier} view={LOCATIONS_PATH} primaryAction={add} />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(map) => map.id}
        caption="Location mappings"
        exportName={`courier-locations-${courier}`}
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search a district, upazila or area",
            }}
            filters={[
              {
                key: "courier",
                label: "Courier",
                value: courier,
                options: COURIER_OPTIONS,
                onChange: (value) => update({ courier: value }),
              },
            ]}
            extra={screen.savedViews}
          />
        }
        renderCard={(map) => (
          <div className="flex flex-col gap-1 text-sm">
            <span className="font-medium">{placeText(map)}</span>
            <span>
              City: <LocationRef value={map.city} />
            </span>
            <span>
              Zone: <LocationRef value={map.zone} />
            </span>
            <span>
              Area: <LocationRef value={map.courierArea} />
            </span>
            {manage ? (
              <MapRowActions
                map={map}
                onEdit={() => setEditing({ title: "Change the mapping", form: formFromMap(map) })}
                onRemove={() => setRemoving(map)}
              />
            ) : null}
          </div>
        )}
        empty={
          <EmptyState
            icon={MapPin}
            title={state.q ? "No mappings match" : "No places mapped yet"}
            description={
              COURIER_LOCATION_NEEDS[courier].length === 0
                ? `${COURIER_PROVIDER_LABELS[courier]} reads the address as written; it needs no mapping.`
                : "Map the districts and upazilas you ship to. Places not mapped lists those recent orders went to."
            }
            action={state.q ? undefined : add}
          />
        }
      />
      {editing ? (
        <MapDialog
          courier={courier}
          title={editing.title}
          initial={editing.form}
          onClose={closeEditor}
        />
      ) : null}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => (open ? undefined : setRemoving(null))}
        title={`Remove the mapping for ${removing ? placeText(removing) : ""}?`}
        description="Bookings to this place then use a broader mapping, or are refused until it is mapped again."
        confirmLabel="Remove"
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          if (!removing) return;
          remove.mutate(removing.id, {
            onSuccess: () => {
              toast.success(`Mapping for ${placeText(removing)} removed`);
              setRemoving(null);
            },
            onError: (error) => toast.error(errorMessage(error)),
          });
        }}
      />
    </>
  );
}

function MapRowActions({
  map,
  onEdit,
  onRemove,
}: {
  map: CourierLocationMapDto;
  onEdit: () => void;
  onRemove: () => void;
}) {
  return (
    <span className="flex gap-1">
      <Button
        variant="ghost"
        size="sm"
        onClick={onEdit}
        aria-label={`Change the mapping for ${placeText(map)}`}
      >
        <Pencil aria-hidden />
        Change
      </Button>
      <Button
        variant="ghost"
        size="sm"
        onClick={onRemove}
        aria-label={`Remove the mapping for ${placeText(map)}`}
      >
        <Trash2 aria-hidden />
        Remove
      </Button>
    </span>
  );
}

/** Picks one of the courier's locations at a level (zones of the chosen city, and so on). */
function LocationSelect({
  id,
  courier,
  level,
  parentId,
  value,
  onChange,
  invalid,
}: {
  id: string;
  courier: CourierProvider;
  level: CourierLocationLevel;
  parentId: string;
  value: string;
  onChange: (value: string) => void;
  invalid: boolean;
}) {
  const waiting = level !== "city" && parentId === "";
  const options = useCourierLocationOptions(courier, level, parentId, !waiting);
  if (options.isPending && !waiting) return <Skeleton className="h-9 w-full" />;
  if (options.isError) return <p className="text-sm text-destructive-strong">Could not load.</p>;
  const rows = options.data ?? [];
  return (
    <SelectControl
      id={id}
      value={value}
      onChange={onChange}
      disabled={waiting || rows.length === 0}
      invalid={invalid}
      placeholder={waiting ? `Choose the ${level === "zone" ? "city" : "zone"} first` : "None"}
      noneLabel="None"
      options={rows.map((row) => ({
        value: row.externalId,
        label: row.isActive ? row.name : `${row.name} (no longer listed)`,
      }))}
    />
  );
}

const LEVEL_FIELDS: Readonly<Record<CourierLocationLevel, "cityId" | "zoneId" | "areaId">> = {
  city: "cityId",
  zone: "zoneId",
  area: "areaId",
};

function MapDialog({
  courier,
  title,
  initial,
  onClose,
}: {
  courier: CourierProvider;
  title: string;
  initial: MapForm;
  onClose: () => void;
}) {
  const [form, setForm] = useState(initial);
  const [tried, setTried] = useState(false);
  const [apiProblems, setApiProblems] = useState<MapProblems>({});
  const [failure, setFailure] = useState<string | null>(null);
  const { save } = useLocationMutation();
  const problems = { ...apiProblems, ...mapProblems(courier, form) };
  const shown = (key: keyof MapForm) => (tried ? problems[key] : undefined);
  const needs = COURIER_LOCATION_NEEDS[courier];
  const parents: Readonly<Record<CourierLocationLevel, string>> = {
    city: "",
    zone: form.cityId,
    area: form.zoneId,
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    setApiProblems({});
    setFailure(null);
    if (Object.keys(mapProblems(courier, form)).length > 0) return;
    save.mutate(mapBody(courier, form), {
      onSuccess: (saved) => {
        toast.success(`${placeText(saved)} mapped to ${COURIER_PROVIDER_LABELS[courier]}`);
        onClose();
      },
      onError: (error) => {
        setApiProblems(fieldErrorsOf(error));
        setFailure(errorMessage(error));
      },
    });
  };
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>
              A district alone covers the whole district; add an upazila, or an area in it, for a
              closer match. The closest mapping wins.
            </DialogDescription>
          </DialogHeader>
          <AddressCheck onUse={(geocoded) => setForm(withGeocoded(form, geocoded))} />
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-sm font-semibold">Our place</legend>
            <Field id="map-district" label="District" required error={shown("district")}>
              <SelectControl
                id="map-district"
                value={form.district}
                onChange={(district) => setForm({ ...form, district })}
                placeholder="Choose the district"
                options={DISTRICT_OPTIONS}
                invalid={Boolean(shown("district"))}
              />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field
                id="map-upazila"
                label="Upazila / thana"
                hint="Empty: the whole district."
                error={shown("upazila")}
              >
                <Input
                  id="map-upazila"
                  value={form.upazila}
                  autoComplete="off"
                  onChange={(event) => setForm({ ...form, upazila: event.target.value })}
                />
              </Field>
              <Field
                id="map-area"
                label="Area"
                hint="As written on addresses."
                error={shown("area")}
              >
                <Input
                  id="map-area"
                  value={form.area}
                  autoComplete="off"
                  onChange={(event) => setForm({ ...form, area: event.target.value })}
                />
              </Field>
            </div>
          </fieldset>
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-sm font-semibold">
              {COURIER_PROVIDER_LABELS[courier]}&apos;s location
            </legend>
            {COURIER_LOCATION_LEVELS.map((level) => (
              <Field
                key={level}
                id={`map-courier-${level}`}
                label={COURIER_LOCATION_LEVEL_LABELS[level]}
                hint={needs.includes(level) ? "Needed on bookings." : "Not used by this courier."}
                error={level === "city" ? shown("cityId") : shown(LEVEL_FIELDS[level])}
              >
                <LocationSelect
                  id={`map-courier-${level}`}
                  courier={courier}
                  level={level}
                  parentId={parents[level]}
                  value={form[LEVEL_FIELDS[level]]}
                  onChange={(value) => setForm(withLocation(form, level, value))}
                  invalid={Boolean(shown(LEVEL_FIELDS[level]))}
                />
              </Field>
            ))}
          </fieldset>
          <FormError message={tried ? failure : null} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save the mapping"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** INT-15 (D-216): reads a typed address with the map service, to fill our place from it. */
function AddressCheck({ onUse }: { onUse: (geocoded: GeocodedAddressDto) => void }) {
  const { geocode } = useLocationMutation();
  const [address, setAddress] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const read = () => {
    const found = geocodeProblem(address);
    setProblem(found);
    if (found) return;
    geocode.mutate(
      { address: address.trim(), fresh: false },
      { onError: (error) => setProblem(errorMessage(error)) },
    );
  };
  // Enter reads the address here instead of saving the mapping around it.
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    read();
  };
  const answer = geocode.isPending || problem ? undefined : geocode.data;
  return (
    <section
      aria-labelledby="map-check-heading"
      className="flex flex-col gap-3 rounded-md border border-border p-3"
    >
      <div className="flex flex-col gap-1">
        <h3 id="map-check-heading" className="text-sm font-semibold">
          Read an address
        </h3>
        <p className="text-xs text-muted-foreground">
          Type an address as a customer writes it; the map service names its district, upazila and
          area.
        </p>
      </div>
      <Field id="map-check" label="Address to read" error={problem ?? undefined}>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            id="map-check"
            value={address}
            autoComplete="off"
            placeholder="House 12, Road 3, Mirpur 10, Dhaka"
            aria-invalid={Boolean(problem)}
            onChange={(event) => setAddress(event.target.value)}
            onKeyDown={onKeyDown}
          />
          <Button type="button" variant="outline" onClick={read} disabled={geocode.isPending}>
            {geocode.isPending ? "Reading…" : "Read it"}
          </Button>
        </div>
      </Field>
      {answer?.result ? (
        <ReadAddress geocoded={answer.result} cached={answer.cached} onUse={onUse} />
      ) : null}
      {answer && !answer.result ? (
        <Alert tone="warning" title="The map service could not read this address">
          Check the spelling, or choose the place below yourself.
        </Alert>
      ) : null}
    </section>
  );
}

function ReadAddress({
  geocoded,
  cached,
  onUse,
}: {
  geocoded: GeocodedAddressDto;
  cached: boolean;
  onUse: (geocoded: GeocodedAddressDto) => void;
}) {
  return (
    <Alert tone="info" title={geocodedText(geocoded)}>
      <div className="flex flex-col items-start gap-2">
        <span>
          {geocodedNote(geocoded)}
          {cached ? " · read before" : ""}
        </span>
        <Button type="button" size="sm" variant="outline" onClick={() => onUse(geocoded)}>
          Use this place
        </Button>
      </div>
    </Alert>
  );
}

// Places not mapped -------------------------------------------------------------------------------

/** INT-14: where recent orders went that the courier cannot be booked for yet. */
export function LocationGaps({ initialCourier }: { initialCourier: string | undefined }) {
  const router = useRouter();
  const { can } = useSession();
  const manage = can("integration.manage");
  const [courier, setCourier] = useState(() => courierOf(initialCourier));
  const [days, setDays] = useState<string>(GAP_DAY_CHOICES[1].value);
  const gaps = useLocationGaps(courier, days);
  const [mapping, setMapping] = useState<MapForm | null>(null);
  const choose = (value: string) => {
    const next = courierOf(value);
    setCourier(next);
    router.replace(`${LOCATIONS_PATH}/gaps?courier=${next}`);
  };
  return (
    <>
      <LocationsHeader courier={courier} view={`${LOCATIONS_PATH}/gaps`} />
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="w-full sm:w-56">
          <SelectControl
            id="gaps-courier"
            ariaLabel="Courier"
            value={courier}
            onChange={choose}
            placeholder="Courier"
            options={COURIER_OPTIONS}
          />
        </div>
        <div className="w-full sm:w-64">
          <SelectControl
            id="gaps-days"
            ariaLabel="Orders from"
            value={days}
            onChange={setDays}
            placeholder="Orders from"
            options={GAP_DAY_CHOICES}
          />
        </div>
      </div>
      {gaps.isPending ? <Skeleton className="h-40 w-full" /> : null}
      {gaps.isError ? <ErrorState error={gaps.error} onRetry={() => void gaps.refetch()} /> : null}
      {gaps.data && gaps.data.length === 0 ? (
        <EmptyState
          icon={MapPin}
          title="Every place is mapped"
          description={`Recent orders can all be booked with ${COURIER_PROVIDER_LABELS[courier]}.`}
        />
      ) : null}
      {gaps.data && gaps.data.length > 0 ? (
        <ul className="flex flex-col divide-y rounded-md border" aria-label="Places not mapped">
          {gaps.data.map((gap) => (
            <li
              key={placeText(gap)}
              className="flex flex-wrap items-center justify-between gap-2 p-3"
            >
              <span className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">{placeText(gap)}</span>
                <span className="text-xs text-muted-foreground">
                  {gap.orders} order{gap.orders === 1 ? "" : "s"} · needs its{" "}
                  {levelsText(gap.missing)}
                </span>
              </span>
              {manage ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setMapping({
                      ...EMPTY_MAP,
                      district: gap.district,
                      upazila: gap.upazila ?? "",
                      area: gap.area ?? "",
                    })
                  }
                  aria-label={`Map ${placeText(gap)}`}
                >
                  Map it
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {mapping ? (
        <MapDialog
          courier={courier}
          title="Map a place"
          initial={mapping}
          onClose={() => setMapping(null)}
        />
      ) : null}
    </>
  );
}

// The courier's own list --------------------------------------------------------------------------

/** INT-14: the courier's cities, zones and areas as last pulled or imported. */
export function CourierLocationList() {
  const { can } = useSession();
  const manage = can("integration.manage");
  const screen = useListScreen<CourierLocationDto>({
    screen: "couriers.locations",
    path: "/couriers/locations",
    queryKey: (query) => [...courierKeys.locations, "list", query],
    sort: "name",
    filters: { courier: DEFAULT_COURIER, level: "" },
  });
  const { state, update } = screen;
  const courier = courierOf(state.filters.courier);
  const { sync } = useLocationMutation();
  const [importing, setImporting] = useState(false);
  const columns: ColumnDef<CourierLocationDto>[] = [
    {
      id: "name",
      header: "Name",
      meta: { label: "Name", sortField: "name", csv: (row) => row.name },
      cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
    },
    {
      id: "level",
      header: "Level",
      meta: { label: "Level", csv: (row) => row.level },
      cell: ({ row }) => COURIER_LOCATION_LEVEL_LABELS[row.original.level],
    },
    {
      id: "externalId",
      header: "Courier's id",
      meta: { label: "Courier's id", csv: (row) => row.externalId },
      cell: ({ row }) => <span className="font-mono">{row.original.externalId}</span>,
    },
    {
      id: "parentId",
      header: "Under",
      meta: { label: "Under", csv: (row) => row.parentId ?? "", lowPriority: true },
      cell: ({ row }) => <span className="font-mono">{row.original.parentId ?? "—"}</span>,
    },
    {
      id: "postcode",
      header: "Postcode",
      meta: { label: "Postcode", csv: (row) => row.postcode ?? "", lowPriority: true },
      cell: ({ row }) => row.original.postcode ?? "—",
    },
    {
      id: "status",
      header: "Status",
      meta: { label: "Status", csv: (row) => (row.isActive ? "Listed" : "No longer listed") },
      cell: ({ row }) => (
        <Badge tone={row.original.isActive ? "success" : "neutral"}>
          {row.original.isActive ? "Listed" : "No longer listed"}
        </Badge>
      ),
    },
  ];
  const runSync = () =>
    sync.mutate(courier, {
      onSuccess: (result) =>
        toast.success(
          `${COURIER_PROVIDER_LABELS[courier]}: ${result.added} added · ${result.updated} updated · ${result.deactivated} no longer listed`,
        ),
      onError: (error) => toast.error(errorMessage(error)),
    });
  return (
    <>
      <LocationsHeader
        courier={courier}
        view={`${LOCATIONS_PATH}/list`}
        primaryAction={
          manage ? (
            <Button onClick={runSync} disabled={sync.isPending}>
              <RefreshCw aria-hidden className={cn(sync.isPending && "animate-spin")} />
              {sync.isPending ? "Fetching…" : `Fetch from ${COURIER_PROVIDER_LABELS[courier]}`}
            </Button>
          ) : undefined
        }
        actions={
          manage
            ? [{ label: "Import a file", icon: FileUp, onSelect: () => setImporting(true) }]
            : []
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(row) => `${row.level}-${row.externalId}`}
        caption={`${COURIER_PROVIDER_LABELS[courier]}'s locations`}
        exportName={`courier-list-${courier}`}
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search a name",
            }}
            filters={[
              {
                key: "courier",
                label: "Courier",
                value: courier,
                options: COURIER_OPTIONS,
                onChange: (value) => update({ courier: value }),
              },
              {
                key: "level",
                label: "Level",
                value: state.filters.level ?? "",
                options: LEVEL_OPTIONS,
                onChange: (level) => update({ level }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(row) => (
          <div className="flex flex-col gap-1 text-sm">
            <span className="flex items-center justify-between gap-2">
              <span className="font-medium">{row.name}</span>
              {row.isActive ? null : <Badge tone="neutral">No longer listed</Badge>}
            </span>
            <span className="text-muted-foreground">
              {COURIER_LOCATION_LEVEL_LABELS[row.level]} ·{" "}
              <span className="font-mono">{row.externalId}</span>
              {row.parentId ? ` · under ${row.parentId}` : ""}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={MapPin}
            title={state.q || state.filters.level ? "No locations match" : "No list yet"}
            description={
              state.q || state.filters.level
                ? "Try another name or level."
                : `Fetch ${COURIER_PROVIDER_LABELS[courier]}'s list from its service, or import its location file.`
            }
          />
        }
      />
      {importing ? <ImportDialog courier={courier} onClose={() => setImporting(false)} /> : null}
    </>
  );
}

const PREVIEW_PROBLEMS = 10;

function ImportDialog({ courier, onClose }: { courier: CourierProvider; onClose: () => void }) {
  const [text, setText] = useState("");
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const { importFile } = useLocationMutation();
  const read = readLocationFile(text);
  const problem = importProblem(courier, read.rows);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    setFailure(null);
    if (problem || read.problems.length > 0) return;
    importFile.mutate(
      { courier, rows: read.rows },
      {
        onSuccess: (result) => {
          toast.success(
            `${COURIER_PROVIDER_LABELS[courier]}: ${result.added} added · ${result.updated} updated · ${result.deactivated} no longer listed`,
          );
          onClose();
        },
        onError: (error) => setFailure(errorMessage(error)),
      },
    );
  };
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Import {COURIER_PROVIDER_LABELS[courier]}&apos;s locations</DialogTitle>
            <DialogDescription>
              Paste the courier&apos;s file as CSV, one location a line: level (city, zone or area),
              the courier&apos;s id, name, the parent&apos;s id, postcode. Locations missing from
              the file are marked no longer listed.
            </DialogDescription>
          </DialogHeader>
          <Field
            id="import-file"
            label="Locations"
            hint={`${read.rows.length} read${read.problems.length > 0 ? ` · ${read.problems.length} with problems` : ""}`}
            error={tried ? (problem ?? undefined) : undefined}
          >
            <Textarea
              id="import-file"
              rows={8}
              value={text}
              className="font-mono text-xs"
              placeholder={"city,1,Dhaka\nzone,11,Gulshan,1\narea,111,Gulshan 1,11,1212"}
              onChange={(event) => setText(event.target.value)}
            />
          </Field>
          {read.problems.length > 0 ? (
            <Alert tone="warning" title="Fix these lines first">
              <ul className="list-disc pl-4" aria-label="Lines with problems">
                {read.problems.slice(0, PREVIEW_PROBLEMS).map((entry) => (
                  <li key={entry.line}>
                    Line {entry.line}: {entry.reason}
                  </li>
                ))}
              </ul>
            </Alert>
          ) : null}
          <FormError message={failure} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={importFile.isPending}>
              {importFile.isPending ? "Importing…" : "Import"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
