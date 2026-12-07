"use client";

import {
  FIXTURE_KIND_LABELS,
  milliQty,
  PLANOGRAM_SLOT_STATUS_LABELS,
  uuidv7,
  type CatalogSearchResultDto,
  type FixtureDto,
  type PlanogramSlotDto,
} from "@supershop/shared";
import { ChevronLeft, ChevronRight, LayoutGrid, Pencil, Plus, Power, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EntityPicker } from "@/components/entity-picker";
import { describedBy, Field } from "@/components/form/field";
import { useUnsavedChangesGuard } from "@/components/form/form-layout";
import { Qty } from "@/components/money";
import { PageHeader, type HeaderAction } from "@/components/page-header";
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { searchCatalog } from "@/features/suppliers/api";
import { PLANOGRAM, useCompliance, useFixture, useShelfMutation } from "./api";
import { FixtureDialog, FixtureStatusBadge } from "./fixtures";
import {
  baysOf,
  capacityOf,
  changesText,
  countByBay,
  fixtureShape,
  layoutBody,
  layoutChanges,
  layoutOf,
  layoutProblems,
  newSlotForm,
  nextPosition,
  shelvesTopDown,
  slotFormOf,
  slotOf,
  slotProblems,
  slotsOn,
  SLOT_STATUS_TONES,
  slotText,
  type LayoutSlot,
  type LayoutVariant,
  type SlotForm,
} from "./planogram-model";

/**
 * CAT-17 (D-186): one fixture, bay by bay, shelves from the top down as seen in the shop. With
 * `planogram.manage` the layout is edited here and saved whole, with a reason for the audit log.
 */

const variantOf = (result: CatalogSearchResultDto): LayoutVariant => ({
  id: result.variantId,
  sku: result.sku,
  name:
    result.variantName === "Standard" || result.variantName === result.productName
      ? result.productName
      : `${result.productName} — ${result.variantName}`,
  unitCode: result.unitCode,
  byMeasure: result.saleType !== "piece",
});

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function SlotDialog({
  fixture,
  editing,
  form: initial,
  others,
  onSave,
  onRemove,
  onClose,
}: {
  fixture: FixtureDto;
  editing: boolean;
  form: SlotForm;
  others: readonly LayoutSlot[];
  onSave: (form: SlotForm, variant: LayoutVariant) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState<SlotForm>(initial);
  const [tried, setTried] = useState(false);
  const problems = slotProblems(form, fixture, others);
  const shown = (key: string) => (tried ? problems[key] : undefined);
  const set = (patch: Partial<SlotForm>) => setForm((current) => ({ ...current, ...patch }));
  const unit = form.variant?.unitCode ?? "pcs";
  const fraction = form.variant?.byMeasure ?? false;
  const submit = () => {
    setTried(true);
    if (Object.keys(problems).length > 0 || !form.variant) return;
    onSave(form, form.variant);
  };
  const numberField = (
    key: "bay" | "shelf" | "position" | "facings" | "depth" | "stack",
    label: string,
    hint?: string,
  ) => (
    <Field id={`slot-${key}`} label={label} required error={shown(key)} hint={hint}>
      <Input
        {...describedBy(`slot-${key}`, shown(key))}
        inputMode="numeric"
        value={form[key]}
        onChange={(event) => set({ [key]: event.target.value })}
      />
    </Field>
  );
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{editing ? "Change this slot" : "Place an item"}</DialogTitle>
            <DialogDescription>
              Shelves count from the bottom, positions from the left. The layout is saved when you
              press Save layout.
            </DialogDescription>
          </DialogHeader>
          <Field id="slot-variant" label="Item" required error={shown("variant")}>
            <EntityPicker<LayoutVariant>
              id="slot-variant"
              value={form.variant}
              onChange={(variant) => set({ variant })}
              search={async (q) => (await searchCatalog(q)).map(variantOf)}
              onScan={async (code) => {
                const [match] = await searchCatalog(code);
                return match ? variantOf(match) : null;
              }}
              getKey={(variant) => variant.id}
              renderOption={(variant) => (
                <span className="flex flex-col">
                  <span>{variant.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">{variant.sku}</span>
                </span>
              )}
              renderValue={(variant) => `${variant.sku} · ${variant.name}`}
              placeholder="Name, SKU or scan a barcode"
              queryKey={["shelf", "pick-variant"]}
              invalid={Boolean(shown("variant"))}
            />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            {numberField("bay", "Bay")}
            {numberField("shelf", "Shelf")}
            {numberField("position", "Position")}
          </div>
          <div className="grid grid-cols-3 gap-3">
            {numberField("facings", "Facings", "Side by side")}
            {numberField("depth", "Deep")}
            {numberField("stack", "Stacked")}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              id="slot-capacity"
              label="Shelf holds"
              required={fraction}
              error={shown("capacityMilli")}
              hint={
                fraction
                  ? "Sold by weight or volume: enter what fits"
                  : "Empty: facings × deep × stacked"
              }
            >
              <QtyInput
                {...describedBy("slot-capacity", shown("capacityMilli"))}
                value={form.capacityMilli === null ? null : milliQty(form.capacityMilli)}
                onChange={(value) => set({ capacityMilli: value })}
                unit={unit}
                allowsFraction={fraction}
              />
            </Field>
            <Field
              id="slot-min"
              label="Fill below"
              error={shown("minDisplayMilli")}
              hint="Empty: one full row of facings"
            >
              <QtyInput
                {...describedBy("slot-min", shown("minDisplayMilli"))}
                value={form.minDisplayMilli === null ? null : milliQty(form.minDisplayMilli)}
                onChange={(value) => set({ minDisplayMilli: value })}
                unit={unit}
                allowsFraction={fraction}
              />
            </Field>
          </div>
          <DialogFooter className="sm:justify-between">
            {editing ? (
              <Button variant="outline" onClick={onRemove}>
                <Trash2 aria-hidden />
                Take off the shelf
              </Button>
            ) : (
              <span />
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit">{editing ? "Done" : "Place item"}</Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SlotCard({
  slot,
  status,
  onEdit,
}: {
  slot: LayoutSlot;
  status: PlanogramSlotDto | undefined;
  onEdit: (() => void) | null;
}) {
  const capacity = capacityOf(slot);
  const body = (
    <>
      <span className="flex items-start justify-between gap-2">
        <span className="font-mono text-xs text-muted-foreground">
          {slot.position}. {slot.variant.sku}
        </span>
        {status ? (
          <Badge tone={SLOT_STATUS_TONES[status.status]}>
            {PLANOGRAM_SLOT_STATUS_LABELS[status.status]}
          </Badge>
        ) : null}
      </span>
      <span className="line-clamp-2 font-medium">{slot.variant.name}</span>
      <span className="text-xs text-muted-foreground">
        {slot.facings} × {slot.depth} × {slot.stack} · holds{" "}
        <Qty value={milliQty(capacity)} unit={slot.variant.unitCode} />
        {status ? (
          <>
            {" "}
            · <Qty value={milliQty(status.onHandMilli)} unit={slot.variant.unitCode} /> on hand
          </>
        ) : null}
      </span>
    </>
  );
  const className =
    "flex w-full min-w-0 flex-col gap-1 rounded-md border bg-card p-2 text-left text-sm";
  return (
    <li className="w-full sm:w-56">
      {onEdit ? (
        <button
          type="button"
          className={`${className} hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none`}
          onClick={onEdit}
          aria-label={`Change ${slotText(slot)}: ${slot.variant.name}`}
        >
          {body}
        </button>
      ) : (
        <div className={className}>{body}</div>
      )}
    </li>
  );
}

function BayView({
  fixture,
  bay,
  slots,
  statuses,
  editing,
  onAdd,
  onEdit,
}: {
  fixture: FixtureDto;
  bay: number;
  slots: readonly LayoutSlot[];
  statuses: ReadonlyMap<string, PlanogramSlotDto>;
  editing: boolean;
  onAdd: (shelf: number) => void;
  onEdit: (slot: LayoutSlot) => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Bay {bay}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col divide-y">
        {shelvesTopDown(fixture.shelvesPerBay).map((shelf) => {
          const onShelf = slotsOn(slots, bay, shelf);
          const full = nextPosition(slots, bay, shelf) === null;
          return (
            <section
              key={shelf}
              aria-label={`Bay ${bay}, shelf ${shelf}`}
              className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-medium">
                  Shelf {shelf}
                  {shelf === 1 ? <span className="text-muted-foreground"> (bottom)</span> : null}
                </h3>
                {editing ? (
                  <Button size="sm" variant="outline" disabled={full} onClick={() => onAdd(shelf)}>
                    <Plus aria-hidden />
                    Place an item
                  </Button>
                ) : null}
              </div>
              {onShelf.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing placed.</p>
              ) : (
                <ul className="flex flex-wrap gap-2">
                  {onShelf.map((slot) => (
                    <SlotCard
                      key={slot.key}
                      slot={slot}
                      status={editing ? undefined : statuses.get(slot.key)}
                      onEdit={editing ? () => onEdit(slot) : null}
                    />
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </CardContent>
    </Card>
  );
}

function BayChooser({
  fixture,
  bay,
  counts,
  onChange,
}: {
  fixture: FixtureDto;
  bay: number;
  counts: ReadonlyMap<number, number>;
  onChange: (bay: number) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Button
        size="icon"
        variant="outline"
        aria-label="Previous bay"
        disabled={bay <= 1}
        onClick={() => onChange(bay - 1)}
      >
        <ChevronLeft aria-hidden />
      </Button>
      <div className="w-48">
        <SelectControl
          id="planogram-bay"
          ariaLabel="Bay"
          value={String(bay)}
          onChange={(value) => onChange(Number(value))}
          options={baysOf(fixture.bays).map((entry) => ({
            value: String(entry),
            label: `Bay ${entry} (${plural(counts.get(entry) ?? 0, "item", "items")})`,
          }))}
          placeholder="Bay"
        />
      </div>
      <Button
        size="icon"
        variant="outline"
        aria-label="Next bay"
        disabled={bay >= fixture.bays}
        onClick={() => onChange(bay + 1)}
      >
        <ChevronRight aria-hidden />
      </Button>
    </div>
  );
}

type SlotEdit = { key: string | null; form: SlotForm };

export function FixturePage({ id }: { id: string }) {
  const { can } = useSession();
  const planogram = useFixture(id);
  const showStock = can("stock.view");
  const compliance = useCompliance({ fixtureId: id }, showStock);
  const save = useShelfMutation<unknown>();
  const [draft, setDraft] = useState<LayoutSlot[] | null>(null);
  const [reason, setReason] = useState("");
  const [bay, setBay] = useState(1);
  const [slotEdit, setSlotEdit] = useState<SlotEdit | null>(null);
  const [changing, setChanging] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const saved = useMemo(
    () => (planogram.data ? layoutOf(planogram.data.positions) : []),
    [planogram.data],
  );
  const changes = layoutChanges(saved, draft ?? saved);
  const guard = useUnsavedChangesGuard(draft !== null && changes.total > 0);
  const statuses = useMemo(
    () =>
      new Map(
        (showStock && compliance.data ? compliance.data.slots : []).map((slot) => [slot.id, slot]),
      ),
    [compliance.data, showStock],
  );

  const crumbs = [
    { label: "Inventory", href: "/inventory" },
    { label: "Planogram", href: PLANOGRAM },
  ];
  if (planogram.isPending || planogram.isError)
    return (
      <>
        <PageHeader title="Fixture" breadcrumbs={crumbs} />
        {planogram.isPending ? (
          <PageSkeleton rows={6} />
        ) : (
          <ErrorState error={planogram.error} onRetry={() => void planogram.refetch()} />
        )}
      </>
    );

  const { fixture } = planogram.data;
  const slots = draft ?? saved;
  const editing = draft !== null;
  const shownBay = Math.min(bay, fixture.bays);
  const problems = editing ? layoutProblems(slots, fixture) : [];
  const manage = can("planogram.manage");

  const startEditing = () => {
    setDraft(saved);
    setReason("");
    setFailure(null);
  };
  const discard = () => {
    setDraft(null);
    setFailure(null);
  };
  const submit = () => {
    if (!draft || problems.length > 0) return;
    setFailure(null);
    save.mutate(
      {
        method: "put",
        path: `/planogram/fixtures/${fixture.id}/positions`,
        body: layoutBody(draft, reason),
      },
      {
        onSuccess: () => {
          toast.success(`${fixture.code} layout saved`);
          setDraft(null);
        },
        onError: (error) => setFailure(errorMessage(error)),
      },
    );
  };
  const toggle = () =>
    save.mutate(
      {
        method: "patch",
        path: `/planogram/fixtures/${fixture.id}`,
        body: { isActive: !fixture.isActive },
      },
      {
        onSuccess: () => {
          toast.success(
            fixture.isActive ? `${fixture.code} taken out of use` : `${fixture.code} back in use`,
          );
          setToggling(false);
        },
        onError: (error) => {
          toast.error(errorMessage(error));
          setToggling(false);
        },
      },
    );
  const applySlot = (form: SlotForm, variant: LayoutVariant) => {
    if (!slotEdit || !draft) return;
    const key = slotEdit.key ?? uuidv7();
    const slot = slotOf(key, form, variant);
    setDraft(
      slotEdit.key === null
        ? [...draft, slot]
        : draft.map((entry) => (entry.key === slotEdit.key ? slot : entry)),
    );
    setBay(slot.bay);
    setSlotEdit(null);
  };
  const removeSlot = () => {
    if (!slotEdit || !draft) return;
    setDraft(draft.filter((entry) => entry.key !== slotEdit.key));
    setSlotEdit(null);
  };

  const actions: HeaderAction[] =
    manage && !editing
      ? [
          { label: "Change details", icon: Pencil, onSelect: () => setChanging(true) },
          {
            label: fixture.isActive ? "Take out of use" : "Put back in use",
            icon: Power,
            onSelect: () => setToggling(true),
          },
        ]
      : [];
  const counts = countByBay(slots);
  const description = [
    FIXTURE_KIND_LABELS[fixture.kind],
    fixtureShape(fixture),
    fixture.location ? `${fixture.location.code} · ${fixture.location.name}` : null,
    fixture.branch.name,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <PageHeader
        title={`${fixture.code} · ${fixture.name}`}
        description={description}
        breadcrumbs={[...crumbs, { label: fixture.code }]}
        meta={<FixtureStatusBadge fixture={fixture} />}
        primaryAction={
          manage && !editing && fixture.isActive ? (
            <Button onClick={startEditing}>
              <LayoutGrid aria-hidden />
              Edit layout
            </Button>
          ) : null
        }
        actions={actions}
      />
      <div className="flex flex-col gap-4">
        {fixture.notes ? <p className="text-sm text-muted-foreground">{fixture.notes}</p> : null}
        {editing ? (
          <Card className="sticky top-16 z-10">
            <CardContent className="flex flex-col gap-3 pt-6">
              <p className="text-sm font-medium" aria-live="polite">
                Editing the layout: {changesText(changes)}
              </p>
              {problems.length > 0 ? (
                <Alert tone="destructive" title="Fix these before saving">
                  <ul className="list-disc pl-5">
                    {problems.map((problem) => (
                      <li key={problem}>{problem}</li>
                    ))}
                  </ul>
                </Alert>
              ) : null}
              {failure ? (
                <p role="alert" className="text-sm text-destructive-strong">
                  {failure}
                </p>
              ) : null}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <Field id="layout-reason" label="Why (for the audit log)" className="flex-1">
                  <Input
                    {...describedBy("layout-reason")}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    placeholder="e.g. New season layout"
                  />
                </Field>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={discard} disabled={save.isPending}>
                    Discard
                  </Button>
                  <Button
                    onClick={submit}
                    disabled={save.isPending || changes.total === 0 || problems.length > 0}
                  >
                    Save layout
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        ) : null}
        {showStock && compliance.isError ? (
          <ErrorState error={compliance.error} onRetry={() => void compliance.refetch()} />
        ) : null}
        {slots.length === 0 && !editing ? (
          <EmptyState
            icon={LayoutGrid}
            title="Nothing on this fixture yet"
            description="Place items on its shelves so staff know where they go and the shelf report can tell what to fill."
            action={
              manage && fixture.isActive ? (
                <Button onClick={startEditing}>
                  <LayoutGrid aria-hidden />
                  Edit layout
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <BayChooser fixture={fixture} bay={shownBay} counts={counts} onChange={setBay} />
            <BayView
              fixture={fixture}
              bay={shownBay}
              slots={slots}
              statuses={statuses}
              editing={editing}
              onAdd={(shelf) =>
                setSlotEdit({
                  key: null,
                  form: newSlotForm(shownBay, shelf, nextPosition(slots, shownBay, shelf) ?? 1),
                })
              }
              onEdit={(slot) => setSlotEdit({ key: slot.key, form: slotFormOf(slot) })}
            />
            {!editing ? (
              <p className="text-xs text-muted-foreground">
                Facings × deep × stacked. A shelf needs filling below its minimum, one full row of
                facings unless set. {plural(slots.length, "item", "items")} on this fixture.
              </p>
            ) : null}
          </>
        )}
      </div>
      {slotEdit && draft ? (
        <SlotDialog
          fixture={fixture}
          editing={slotEdit.key !== null}
          form={slotEdit.form}
          others={draft.filter((entry) => entry.key !== slotEdit.key)}
          onSave={applySlot}
          onRemove={removeSlot}
          onClose={() => setSlotEdit(null)}
        />
      ) : null}
      {changing ? <FixtureDialog fixture={fixture} open onOpenChange={setChanging} /> : null}
      <ConfirmDialog
        open={toggling}
        onOpenChange={setToggling}
        title={
          fixture.isActive ? `Take ${fixture.code} out of use?` : `Put ${fixture.code} back in use?`
        }
        description={
          fixture.isActive
            ? "Its layout is kept but it leaves the shelf report and the label locations."
            : "It counts again in the shelf report and on the labels."
        }
        confirmLabel={fixture.isActive ? "Take out of use" : "Put back in use"}
        pending={save.isPending}
        onConfirm={toggle}
      />
      {guard}
    </>
  );
}
