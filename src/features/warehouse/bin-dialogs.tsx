"use client";

import {
  formatQty,
  milliQty,
  uuidv7,
  type BinDetailDto,
  type BinDto,
  type BinStockLineDto,
  type MilliQty,
  type UnbinnedStockLineDto,
} from "@supershop/shared";
import { ArrowRightLeft } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EntityPicker } from "@/components/entity-picker";
import { Field, FormError } from "@/components/form/field";
import { QtyInput } from "@/components/qty-input";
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
import { errorMessage } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { binPlace, stockLineText, useWarehouseMutation, warehouseKeys } from "./api";

/** A move's target: another bin of the location, or back to the location's dock (no bin). */
type Target = { kind: "bin"; bin: BinDto } | { kind: "dock" };

/** WMS-02: moves stock out of this bin to another bin or the dock, or into it from the dock. */
function MoveForm({
  bin,
  line,
  direction,
  onDone,
}: {
  bin: BinDetailDto;
  line: BinStockLineDto | UnbinnedStockLineDto;
  direction: "out" | "in";
  onDone: () => void;
}) {
  const mutation = useWarehouseMutation();
  const [id] = useState(() => uuidv7());
  const available = "qtyMilli" in line ? line.qtyMilli : line.unbinnedMilli;
  const [qty, setQty] = useState<MilliQty | null>(milliQty(available));
  const [targetKind, setTargetKind] = useState<"bin" | "dock">("bin");
  const [target, setTarget] = useState<BinDto | null>(null);
  const [tried, setTried] = useState(false);
  const chosen: Target | null =
    direction === "in"
      ? null
      : targetKind === "dock"
        ? { kind: "dock" }
        : target
          ? { kind: "bin", bin: target }
          : null;
  const problems: Record<string, string> = {};
  if (qty === null || qty <= 0) problems.qty = "Enter how much";
  else if (qty > available) problems.qty = `At most ${formatQty(milliQty(available))}`;
  if (direction === "out" && !chosen) problems.target = "Choose the bin";
  const searchBins = async (q: string) =>
    (
      await api.list<BinDto>("/bins", {
        query: { locationId: bin.location.id, q, status: "active", pageSize: 20, sort: "code" },
      })
    ).data.filter((entry) => entry.id !== bin.id);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length > 0) return;
        const body = {
          id,
          variantId: line.variant.id,
          batchId: line.batch?.id ?? null,
          qtyMilli: qty,
          fromBinId: direction === "in" ? null : bin.id,
          toBinId: direction === "in" ? bin.id : chosen?.kind === "bin" ? chosen.bin.id : null,
        };
        mutation.mutate(
          { method: "post", path: "/bins/moves", body },
          {
            onSuccess: () => {
              toast.success(
                direction === "in"
                  ? `Moved into ${bin.code}`
                  : `Moved to ${chosen?.kind === "bin" ? chosen.bin.code : "the dock"}`,
              );
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {direction === "in" ? `Into ${bin.code}` : `Move out of ${bin.code}`}
        </DialogTitle>
        <DialogDescription>
          {stockLineText(line)}: {formatQty(milliQty(available))} {line.variant.unitCode}{" "}
          {direction === "in" ? "waiting at the dock" : "in this bin"}. Branch stock does not
          change.
        </DialogDescription>
      </DialogHeader>
      {direction === "out" ? (
        <>
          <Field id="move-kind" label="To">
            <SelectControl
              id="move-kind"
              value={targetKind}
              onChange={(value) => setTargetKind(value as "bin" | "dock")}
              placeholder="To"
              options={[
                { value: "bin", label: "Another bin" },
                { value: "dock", label: "The dock (no bin)" },
              ]}
            />
          </Field>
          {targetKind === "bin" ? (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="move-bin" className="text-sm font-medium">
                Bin
              </label>
              <EntityPicker<BinDto>
                id="move-bin"
                value={target}
                onChange={setTarget}
                search={searchBins}
                onScan={async (code) =>
                  (await searchBins(code)).find((entry) => entry.code === code.toUpperCase()) ??
                  null
                }
                getKey={(entry) => entry.id}
                renderOption={(entry) => (
                  <span className="flex flex-col">
                    <span className="font-mono">{entry.code}</span>
                    <span className="text-xs text-muted-foreground">{binPlace(entry)}</span>
                  </span>
                )}
                renderValue={(entry) => entry.code}
                placeholder="Scan or type the bin code"
                queryKey={[...warehouseKeys.all, "bin-search", bin.location.id]}
                invalid={Boolean(tried && problems.target)}
              />
              {tried && problems.target ? (
                <p className="text-sm text-destructive-strong">{problems.target}</p>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
      <Field id="move-qty" label="How much" required error={tried ? problems.qty : undefined}>
        <QtyInput
          id="move-qty"
          value={qty}
          onChange={setQty}
          unit={line.variant.unitCode}
          allowsFraction={line.variant.unitCode === "kg" || line.variant.unitCode === "l"}
        />
      </Field>
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          <ArrowRightLeft aria-hidden />
          Move
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Capacity, pickability, walking order and in use; the code and place stay as labelled. */
function EditBinForm({ bin, onDone }: { bin: BinDetailDto; onDone: () => void }) {
  const mutation = useWarehouseMutation();
  const [capacity, setCapacity] = useState<MilliQty | null>(
    bin.capacityMilli === null ? null : milliQty(bin.capacityMilli),
  );
  const [pickable, setPickable] = useState(bin.isPickable);
  const [active, setActive] = useState(bin.isActive);
  const [sortOrder, setSortOrder] = useState(String(bin.sortOrder));
  const [tried, setTried] = useState(false);
  const problems: Record<string, string> = {};
  if (capacity !== null && capacity < bin.usedMilli)
    problems.capacity = `It holds ${formatQty(milliQty(bin.usedMilli))} now`;
  if (!/^\d{1,7}$/.test(sortOrder)) problems.sortOrder = "A whole number";
  if (!active && bin.usedMilli > 0) problems.active = "Move its stock out first";
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length > 0) return;
        mutation.mutate(
          {
            method: "patch",
            path: `/bins/${bin.id}`,
            body: {
              capacityMilli: capacity,
              isPickable: pickable,
              isActive: active,
              sortOrder: Number(sortOrder),
              ifUnmodifiedSince: bin.updatedAt,
            },
          },
          {
            onSuccess: () => {
              toast.success(`Bin ${bin.code} saved`);
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Edit {bin.code}</DialogTitle>
        <DialogDescription>{binPlace(bin)}</DialogDescription>
      </DialogHeader>
      <Field
        id="edit-capacity"
        label="Holds at most"
        hint="Units; empty for no limit"
        error={tried ? problems.capacity : undefined}
      >
        <QtyInput
          id="edit-capacity"
          value={capacity}
          onChange={setCapacity}
          unit="units"
          allowsFraction={false}
        />
      </Field>
      <Field
        id="edit-sort"
        label="Walking order"
        hint="Pickers visit bins from low to high"
        error={tried ? problems.sortOrder : undefined}
      >
        <Input
          id="edit-sort"
          inputMode="numeric"
          value={sortOrder}
          onChange={(event) => setSortOrder(event.target.value)}
        />
      </Field>
      <SwitchRow
        id="edit-pickable"
        label="Pickers take from it"
        checked={pickable}
        onCheckedChange={setPickable}
      />
      <SwitchRow
        id="edit-active"
        label="In use"
        description={
          tried && problems.active ? problems.active : "An empty bin can be taken out of use."
        }
        checked={active}
        onCheckedChange={setActive}
      />
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}

/** What the bin page's dialog is doing: editing the bin, or moving one line out or in. */
export type BinDialogState =
  | { kind: "edit" }
  | { kind: "out"; line: BinStockLineDto }
  | { kind: "in"; line: UnbinnedStockLineDto };

/** The bin page's dialog; loaded only when it opens. */
export function BinDialog({
  bin,
  dialog,
  onClose,
}: {
  bin: BinDetailDto;
  dialog: BinDialogState;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        {dialog.kind === "edit" ? <EditBinForm bin={bin} onDone={onClose} /> : null}
        {dialog.kind === "out" ? (
          <MoveForm bin={bin} line={dialog.line} direction="out" onDone={onClose} />
        ) : null}
        {dialog.kind === "in" ? (
          <MoveForm bin={bin} line={dialog.line} direction="in" onDone={onClose} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
