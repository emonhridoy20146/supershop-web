"use client";

import {
  formatBDT,
  paisa,
  uuidv7,
  WEEKDAY_LABELS,
  type DeliverySlotDto,
  type DeliveryZoneDto,
  type Paisa,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import {
  CalendarClock,
  GalleryHorizontal,
  MapPinned,
  Pencil,
  Plus,
  Power,
  Star,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { describedBy, Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { outlineText, pointText, readOutline } from "@/features/maps/geo";
import { OutlinePreview } from "@/features/maps/outline-preview";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { AddressSearch } from "@/features/store/address-search";
import { api } from "@/lib/api";
import { minutesText, setupKeys, splitList, useSetupMutation } from "./setup-api";

const TABS: readonly SectionTab[] = [
  { href: "/online-orders/zones", label: "Delivery zones", icon: MapPinned },
  { href: "/online-orders/slots", label: "Delivery times", icon: CalendarClock },
  { href: "/online-orders/banners", label: "Banners", icon: GalleryHorizontal },
  { href: "/online-orders/featured", label: "Featured", icon: Star },
];

/** The online shop's set-up screens, side by side. */
export function OnlineShopNav() {
  return <SectionTabs label="Online shop set-up" tabs={TABS} />;
}

// ---------------------------------------------------------------------------------------------
// Zones (ONL-03)

/** ONL-21: the speeds a zone offers, in words. */
export function zoneSpeedsText(
  zone: Pick<
    DeliveryZoneDto,
    "expressEnabled" | "expressSurchargePaisa" | "expressMinutes" | "nextDayEnabled"
  >,
): string {
  const speeds = ["Time slots"];
  if (zone.expressEnabled)
    speeds.push(
      `express within ${minutesText(zone.expressMinutes ?? 60)} (+${formatBDT(paisa(zone.expressSurchargePaisa ?? 0))})`,
    );
  if (zone.nextDayEnabled) speeds.push("next day");
  return speeds.join(" · ");
}

/** Why the zone cannot be saved, by field. */
export function zoneProblems(input: {
  name: string;
  areas: readonly string[];
  postcodes: readonly string[];
  fee: number | null;
  minimum: number | null;
  /** ONL-21: express is optional; when on it needs a surcharge (0 for none) and minutes. */
  express?: { enabled: boolean; surcharge: number | null; minutes: string };
  /** INT-11 (D-171): the outline typed for the map, if any; it can stand for the areas. */
  outline?: string;
}): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!input.name.trim()) problems.name = "Enter a name";
  const drawn = (input.outline ?? "").trim() !== "";
  const outline = drawn ? readOutline(input.outline ?? "") : null;
  if (outline?.error) problems.outline = outline.error;
  if (input.areas.length + input.postcodes.length === 0 && !drawn)
    problems.areas = "List at least one area or postcode, or draw the zone";
  const bad = input.postcodes.find((code) => !/^\d{4}$/.test(code));
  if (bad) problems.postcodes = `${bad} is not a 4-digit postcode`;
  if (input.fee === null) problems.fee = "Enter the delivery fee (0 for free)";
  if (input.minimum === null) problems.minimum = "Enter the minimum order (0 for none)";
  if (input.express?.enabled) {
    if (input.express.surcharge === null)
      problems.expressSurcharge = "Enter the express surcharge (0 for none)";
    const minutes = Number(input.express.minutes);
    if (!Number.isInteger(minutes) || minutes < 15 || minutes > 720)
      problems.expressMinutes = "From 15 minutes to 12 hours (720)";
  }
  return problems;
}

function ZoneForm({
  zone,
  branchId,
  onDone,
}: {
  zone: DeliveryZoneDto | null;
  branchId: string;
  onDone: () => void;
}) {
  const mutation = useSetupMutation();
  const [id] = useState(() => uuidv7());
  const [name, setName] = useState(zone?.name ?? "");
  const [areas, setAreas] = useState(zone?.areas.join("\n") ?? "");
  const [postcodes, setPostcodes] = useState(zone?.postcodes.join(", ") ?? "");
  const [fee, setFee] = useState<Paisa | null>(zone ? paisa(zone.feePaisa) : null);
  const [minimum, setMinimum] = useState<Paisa | null>(paisa(zone?.minOrderPaisa ?? 0));
  const [express, setExpress] = useState(zone?.expressEnabled ?? false);
  const [surcharge, setSurcharge] = useState<Paisa | null>(paisa(zone?.expressSurchargePaisa ?? 0));
  const [minutes, setMinutes] = useState(String(zone?.expressMinutes ?? 60));
  const [nextDay, setNextDay] = useState(zone?.nextDayEnabled ?? true);
  const [outline, setOutline] = useState(zone?.polygon ? outlineText(zone.polygon) : "");
  const [tried, setTried] = useState(false);
  const corners = outline.trim() ? (readOutline(outline).corners ?? null) : null;
  const areaList = splitList(areas);
  const postcodeList = splitList(postcodes);
  const problems = zoneProblems({
    name,
    areas: areaList,
    postcodes: postcodeList,
    fee,
    minimum,
    express: { enabled: express, surcharge, minutes },
    outline,
  });
  const shown = (key: string) => (tried ? problems[key] : undefined);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length > 0) return;
        const fields = {
          name: name.trim(),
          areas: areaList,
          postcodes: postcodeList,
          feePaisa: fee,
          minOrderPaisa: minimum,
          expressEnabled: express,
          ...(express
            ? { expressSurchargePaisa: surcharge ?? paisa(0), expressMinutes: Number(minutes) }
            : {}),
          nextDayEnabled: nextDay,
          polygon: corners,
        };
        mutation.mutate(
          zone
            ? {
                method: "patch",
                path: `/delivery-zones/${zone.id}`,
                body: { ...fields, ifUnmodifiedSince: zone.updatedAt },
              }
            : { method: "post", path: "/delivery-zones", body: { id, branchId, ...fields } },
          {
            onSuccess: () => {
              toast.success(zone ? "Zone saved" : "Zone added");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>{zone ? `Edit ${zone.name}` : "Add a delivery zone"}</DialogTitle>
        <DialogDescription>
          An address is served by the zone that lists its area or postcode; the order goes to this
          branch with the zone&apos;s fee.
        </DialogDescription>
      </DialogHeader>
      <Field id="zone-name" label="Name" required error={shown("name")}>
        <Input
          id="zone-name"
          maxLength={80}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <Field
        id="zone-areas"
        label="Areas"
        hint="One per line, as customers write them (e.g. Station Road)."
        error={shown("areas")}
      >
        <Textarea
          id="zone-areas"
          rows={4}
          value={areas}
          onChange={(event) => setAreas(event.target.value)}
        />
      </Field>
      <Field
        id="zone-postcodes"
        label="Postcodes (optional)"
        hint="Separated by commas."
        error={shown("postcodes")}
      >
        <Input
          id="zone-postcodes"
          inputMode="numeric"
          value={postcodes}
          onChange={(event) => setPostcodes(event.target.value)}
        />
      </Field>
      <fieldset className="flex flex-col gap-3 rounded-lg border p-3">
        <legend className="px-1 text-sm font-medium">Outline on the map (optional)</legend>
        <p className="text-xs text-muted-foreground">
          An address pinned on the map inside the outline is served by this zone, whatever its area
          is called. Walk the edge of the zone and list its corners in order.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <Field
            id="zone-outline"
            label="Corners"
            hint="One per line as latitude, longitude (copy them from Google Maps)."
            error={shown("outline")}
            className="flex-1"
          >
            <Textarea
              {...describedBy("zone-outline", shown("outline"))}
              rows={5}
              className="font-mono text-xs"
              placeholder={"24.8512, 89.3701\n24.8519, 89.3842\n24.8401, 89.3850"}
              value={outline}
              onChange={(event) => setOutline(event.target.value)}
            />
          </Field>
          {corners ? (
            <OutlinePreview
              corners={corners}
              label={`Outline of the zone with ${corners.length} corners`}
            />
          ) : null}
        </div>
        <AddressSearch
          prefix="zone"
          label="Add a corner from the map"
          hint="Find a road end, a market or a landmark on the edge of the zone."
          filled={(place) => `${place.text} added as a corner.`}
          onPick={(place) =>
            setOutline((current) =>
              [current.trimEnd(), pointText(place.location)].filter(Boolean).join("\n"),
            )
          }
        />
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="zone-fee" label="Delivery fee" required error={shown("fee")}>
          <MoneyInput id="zone-fee" value={fee} onChange={setFee} />
        </Field>
        <Field
          id="zone-minimum"
          label="Minimum order"
          hint="Items only, without the fee."
          error={shown("minimum")}
        >
          <MoneyInput id="zone-minimum" value={minimum} onChange={setMinimum} />
        </Field>
      </div>
      <fieldset className="flex flex-col gap-3 rounded-lg border p-3">
        <legend className="px-1 text-sm font-medium">Delivery speeds</legend>
        <p className="text-xs text-muted-foreground">
          Orders can always choose a delivery time slot. These add faster or later options.
        </p>
        <label className="flex items-center justify-between gap-3 text-sm">
          <span className="flex flex-col">
            <span className="font-medium">Express</span>
            <span className="text-xs text-muted-foreground">
              Delivered within the minutes below, for the fee plus a surcharge
            </span>
          </span>
          <Switch checked={express} onCheckedChange={setExpress} aria-label="Express delivery" />
        </label>
        {express ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              id="zone-express-surcharge"
              label="Express surcharge"
              hint="On top of the delivery fee."
              error={shown("expressSurcharge")}
            >
              <MoneyInput id="zone-express-surcharge" value={surcharge} onChange={setSurcharge} />
            </Field>
            <Field
              id="zone-express-minutes"
              label="Delivered within (minutes)"
              error={shown("expressMinutes")}
            >
              <Input
                id="zone-express-minutes"
                inputMode="numeric"
                value={minutes}
                onChange={(event) => setMinutes(event.target.value)}
              />
            </Field>
          </div>
        ) : null}
        <label className="flex items-center justify-between gap-3 text-sm">
          <span className="flex flex-col">
            <span className="font-medium">Next day</span>
            <span className="text-xs text-muted-foreground">Any time tomorrow, no slot</span>
          </span>
          <Switch checked={nextDay} onCheckedChange={setNextDay} aria-label="Next-day delivery" />
        </label>
      </fieldset>
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {zone ? "Save" : "Add zone"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** ONL-03: where the active branch delivers, at what fee and from what order size. */
export function DeliveryZones() {
  const { can, activeBranch } = useSession();
  const branchId = activeBranch?.id ?? null;
  const manage = can("delivery_zone.manage");
  const mutation = useSetupMutation();
  const zones = useQuery({
    queryKey: setupKeys.zones(branchId),
    queryFn: () =>
      api.get<DeliveryZoneDto[]>("/delivery-zones", { query: { branchId: branchId ?? undefined } }),
    enabled: branchId !== null,
  });
  const [editing, setEditing] = useState<DeliveryZoneDto | "new" | null>(null);
  const [switching, setSwitching] = useState<DeliveryZoneDto | null>(null);
  const rows = [...(zones.data ?? [])].sort(
    (a, b) =>
      Number(b.isActive) - Number(a.isActive) ||
      a.sortOrder - b.sortOrder ||
      a.name.localeCompare(b.name),
  );
  return (
    <>
      <PageHeader
        title="Delivery zones"
        description={`Where ${activeBranch?.name ?? "this branch"} delivers online orders, the fee and the smallest order.`}
        primaryAction={
          manage ? (
            <Button onClick={() => setEditing("new")}>
              <Plus aria-hidden />
              Add zone
            </Button>
          ) : undefined
        }
      />
      <OnlineShopNav />
      {zones.isPending ? (
        <PageSkeleton rows={4} />
      ) : zones.isError ? (
        <ErrorState error={zones.error} onRetry={() => void zones.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={MapPinned}
          title="No delivery zones"
          description="Without one the website offers only pickup from this branch."
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows.map((zone) => (
            <li key={zone.id} className="flex flex-col gap-2 rounded-lg border bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium">{zone.name}</span>
                {zone.isActive ? (
                  <Badge tone="success">Delivering</Badge>
                ) : (
                  <Badge tone="neutral">Off</Badge>
                )}
              </div>
              <p className="text-sm break-words text-muted-foreground">
                {[
                  ...zone.areas,
                  ...zone.postcodes,
                  ...(zone.polygon ? [`drawn on the map (${zone.polygon.length} corners)`] : []),
                ].join(", ")}
              </p>
              <dl className="grid grid-cols-3 gap-2 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">Fee</dt>
                  <dd className="tabular-nums">
                    <Money value={paisa(zone.feePaisa)} />
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Minimum</dt>
                  <dd className="tabular-nums">
                    <Money value={paisa(zone.minOrderPaisa)} />
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Open orders</dt>
                  <dd className="tabular-nums">{zone.openOrders}</dd>
                </div>
              </dl>
              <p className="text-xs text-muted-foreground">{zoneSpeedsText(zone)}</p>
              {manage ? (
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={() => setEditing(zone)}>
                    <Pencil aria-hidden />
                    Edit<span className="sr-only"> {zone.name}</span>
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setSwitching(zone)}>
                    <Power aria-hidden />
                    {zone.isActive ? "Switch off" : "Switch on"}
                    <span className="sr-only"> {zone.name}</span>
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={editing !== null} onOpenChange={(open) => (open ? null : setEditing(null))}>
        <DialogContent>
          {editing && branchId ? (
            <ZoneForm
              key={editing === "new" ? "new" : editing.id}
              zone={editing === "new" ? null : editing}
              branchId={branchId}
              onDone={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={switching !== null}
        onOpenChange={(open) => (open ? null : setSwitching(null))}
        title={
          switching?.isActive
            ? `Stop delivering to ${switching.name}?`
            : `Deliver to ${switching?.name ?? ""} again?`
        }
        description={
          switching?.isActive
            ? `Orders already placed (${switching.openOrders}) are still delivered; new ones cannot choose it.`
            : "Customers in its areas can order for delivery again."
        }
        confirmLabel={switching?.isActive ? "Switch off" : "Switch on"}
        destructive={switching?.isActive ?? false}
        requireReason={switching?.isActive ?? false}
        pending={mutation.isPending}
        onConfirm={(reason) => {
          if (!switching) return;
          mutation.mutate(
            switching.isActive
              ? {
                  method: "post",
                  path: `/delivery-zones/${switching.id}/deactivate`,
                  body: { reason },
                }
              : { method: "post", path: `/delivery-zones/${switching.id}/activate` },
            {
              onSuccess: () => setSwitching(null),
              onError: (error) => toast.error(errorMessage(error)),
            },
          );
        }}
      />
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Slots (ONL-02, ONL-20)

/** Why the slot cannot be saved, by field. */
export function slotProblems(input: {
  start: string;
  end: string;
  capacity: string;
  cutoff: string;
}): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!/^\d{2}:\d{2}$/.test(input.start)) problems.start = "Enter the start time";
  if (!/^\d{2}:\d{2}$/.test(input.end)) problems.end = "Enter the end time";
  else if (input.end <= input.start) problems.end = "The slot must end after it starts";
  if (!/^\d+$/.test(input.capacity) || Number(input.capacity) < 1)
    problems.capacity = "Orders per slot, at least 1";
  if (!/^\d+$/.test(input.cutoff) || Number(input.cutoff) > 10_080)
    problems.cutoff = "Minutes before the start, up to a week";
  return problems;
}

/** The slots by weekday, Sunday first, each day by start time. */
export function slotsByWeekday(slots: readonly DeliverySlotDto[]) {
  return WEEKDAY_LABELS.map((label, weekday) => ({
    weekday,
    label,
    slots: slots
      .filter((slot) => slot.weekday === weekday)
      .sort((a, b) => a.startTime.localeCompare(b.startTime)),
  })).filter((day) => day.slots.length > 0);
}

function SlotForm({
  slot,
  branchId,
  onDone,
}: {
  slot: DeliverySlotDto | null;
  branchId: string;
  onDone: () => void;
}) {
  const mutation = useSetupMutation();
  const [id] = useState(() => uuidv7());
  const [weekday, setWeekday] = useState(String(slot?.weekday ?? 0));
  const [start, setStart] = useState(slot?.startTime ?? "10:00");
  const [end, setEnd] = useState(slot?.endTime ?? "12:00");
  const [capacity, setCapacity] = useState(String(slot?.capacity ?? 20));
  const [cutoff, setCutoff] = useState(String(slot?.cutoffMinutes ?? 60));
  const [tried, setTried] = useState(false);
  const problems = slotProblems({ start, end, capacity, cutoff });
  const shown = (key: string) => (tried ? problems[key] : undefined);
  const booked = (slot?.openOrders ?? 0) > 0;
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length > 0) return;
        const fields = {
          weekday: Number(weekday),
          startTime: start,
          endTime: end,
          capacity: Number(capacity),
          cutoffMinutes: Number(cutoff),
        };
        mutation.mutate(
          slot
            ? {
                method: "patch",
                path: `/delivery-slots/${slot.id}`,
                body: booked
                  ? {
                      capacity: fields.capacity,
                      cutoffMinutes: fields.cutoffMinutes,
                      ifUnmodifiedSince: slot.updatedAt,
                    }
                  : { ...fields, ifUnmodifiedSince: slot.updatedAt },
              }
            : { method: "post", path: "/delivery-slots", body: { id, branchId, ...fields } },
          {
            onSuccess: () => {
              toast.success(slot ? "Delivery time saved" : "Delivery time added");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>{slot ? "Edit delivery time" : "Add a delivery time"}</DialogTitle>
        <DialogDescription>
          {booked
            ? `${slot?.openOrders ?? 0} open orders are booked into it, so only how many it takes and when it closes can change.`
            : "A window customers choose at checkout, every week on this day."}
        </DialogDescription>
      </DialogHeader>
      <Field id="slot-day" label="Day">
        <SelectControl
          id="slot-day"
          value={weekday}
          onChange={setWeekday}
          placeholder="Day"
          disabled={booked}
          options={WEEKDAY_LABELS.map((label, index) => ({ value: String(index), label }))}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field id="slot-start" label="From" error={shown("start")}>
          <Input
            id="slot-start"
            type="time"
            value={start}
            disabled={booked}
            onChange={(event) => setStart(event.target.value)}
          />
        </Field>
        <Field id="slot-end" label="To" error={shown("end")}>
          <Input
            id="slot-end"
            type="time"
            value={end}
            disabled={booked}
            onChange={(event) => setEnd(event.target.value)}
          />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field id="slot-capacity" label="Orders it takes" error={shown("capacity")}>
          <Input
            id="slot-capacity"
            inputMode="numeric"
            value={capacity}
            onChange={(event) => setCapacity(event.target.value)}
          />
        </Field>
        <Field
          id="slot-cutoff"
          label="Closes (minutes before)"
          error={shown("cutoff")}
          hint={
            /^\d+$/.test(cutoff) ? `Orders close ${minutesText(Number(cutoff))} before.` : undefined
          }
        >
          <Input
            id="slot-cutoff"
            inputMode="numeric"
            value={cutoff}
            onChange={(event) => setCutoff(event.target.value)}
          />
        </Field>
      </div>
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {slot ? "Save" : "Add"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** ONL-02: the weekly delivery windows of the active branch, with places and cut-off. */
export function DeliverySlots() {
  const { can, activeBranch } = useSession();
  const branchId = activeBranch?.id ?? null;
  const manage = can("delivery_zone.manage");
  const mutation = useSetupMutation();
  const slots = useQuery({
    queryKey: setupKeys.slots(branchId),
    queryFn: () =>
      api.get<DeliverySlotDto[]>("/delivery-slots", { query: { branchId: branchId ?? undefined } }),
    enabled: branchId !== null,
  });
  const [editing, setEditing] = useState<DeliverySlotDto | "new" | null>(null);
  const days = slotsByWeekday(slots.data ?? []);
  return (
    <>
      <PageHeader
        title="Delivery times"
        description={`The windows customers can choose for ${activeBranch?.name ?? "this branch"}, how many orders each takes and when it closes.`}
        primaryAction={
          manage ? (
            <Button onClick={() => setEditing("new")}>
              <Plus aria-hidden />
              Add time
            </Button>
          ) : undefined
        }
      />
      <OnlineShopNav />
      {slots.isPending ? (
        <PageSkeleton rows={4} />
      ) : slots.isError ? (
        <ErrorState error={slots.error} onRetry={() => void slots.refetch()} />
      ) : days.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="No delivery times"
          description="Without them, orders are delivered as soon as they are ready."
        />
      ) : (
        <div className="flex flex-col gap-4">
          {days.map((day) => (
            <section
              key={day.weekday}
              aria-labelledby={`day-${day.weekday}`}
              className="flex flex-col gap-2"
            >
              <h2 id={`day-${day.weekday}`} className="text-sm font-semibold text-muted-foreground">
                {day.label}
              </h2>
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {day.slots.map((slot) => (
                  <li key={slot.id} className="flex flex-col gap-1 rounded-lg border bg-card p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium tabular-nums">
                        {slot.startTime}–{slot.endTime}
                      </span>
                      {slot.isActive ? null : <Badge tone="neutral">Off</Badge>}
                    </div>
                    <span className="text-sm text-muted-foreground">
                      {slot.capacity} orders · closes {minutesText(slot.cutoffMinutes)} before ·{" "}
                      {slot.openOrders} booked
                    </span>
                    {manage ? (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <Button variant="outline" size="sm" onClick={() => setEditing(slot)}>
                          <Pencil aria-hidden />
                          Edit
                          <span className="sr-only">
                            {" "}
                            {day.label} {slot.startTime}
                          </span>
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={mutation.isPending}
                          onClick={() =>
                            mutation.mutate(
                              slot.isActive
                                ? {
                                    method: "post",
                                    path: `/delivery-slots/${slot.id}/deactivate`,
                                    body: { reason: "Not offered any more" },
                                  }
                                : { method: "post", path: `/delivery-slots/${slot.id}/activate` },
                              { onError: (error) => toast.error(errorMessage(error)) },
                            )
                          }
                        >
                          <Power aria-hidden />
                          {slot.isActive ? "Switch off" : "Switch on"}
                          <span className="sr-only">
                            {" "}
                            {day.label} {slot.startTime}
                          </span>
                        </Button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      <Dialog open={editing !== null} onOpenChange={(open) => (open ? null : setEditing(null))}>
        <DialogContent>
          {editing && branchId ? (
            <SlotForm
              key={editing === "new" ? "new" : editing.id}
              slot={editing === "new" ? null : editing}
              branchId={branchId}
              onDone={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
