"use client";

import {
  addPaisa,
  formatQty,
  lineAmount,
  milliQty,
  paisa,
  subtractPaisa,
  unitCostOf,
  type CatalogSearchResultDto,
  type GoodsReceiptLineDto,
  type MilliQty,
  type Paisa,
  type PurchaseOrderDto,
  type ResolvedScanDto,
} from "@supershop/shared";
import { CopyPlus, Trash2 } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { EntityPicker } from "@/components/entity-picker";
import { Money, Qty } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { QtyInput } from "@/components/qty-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { itemRefOf, searchResultName, type ItemRef } from "@/features/inventory/line-items";
import { itemName } from "@/features/inventory/stock-list";
import { SelectControl } from "@/features/settings/form-controls";
import { searchCatalog } from "@/features/suppliers/api";
import { api, ApiError } from "@/lib/api";
import type { CostMode } from "./order-lines";

export interface ReceiptLine {
  /** Local key: a product may come in on several lines (one per batch). */
  readonly key: string;
  readonly item: ItemRef;
  /** Whether the product needs an expiry date; null until known from the server. */
  readonly trackExpiry: boolean | null;
  readonly purchaseOrderItemId: string | null;
  /** What is still open on the order line, to compare with what arrived. */
  readonly openMilli: number | null;
  readonly qty: MilliQty | null;
  readonly freeQty: MilliQty | null;
  readonly costMode: CostMode;
  readonly cost: Paisa | null;
  readonly vat: Paisa | null;
  readonly mrp: Paisa | null;
  readonly batchNo: string;
  readonly expiryDate: string;
  readonly manufactureDate: string;
}

let counter = 0;
/** A key unique within the page (a line may be split into batches). */
export const newLineKey = () => `line-${Date.now().toString(36)}-${(counter += 1)}`;

const blank = {
  freeQty: milliQty(0),
  costMode: "unit" as const,
  vat: paisa(0),
  mrp: null,
  batchNo: "",
  expiryDate: "",
  manufactureDate: "",
};

export function lineTotalOfReceipt(line: ReceiptLine): Paisa | null {
  if (line.cost === null || line.qty === null || line.qty <= 0) return null;
  return line.costMode === "total" ? line.cost : lineAmount(line.cost, line.qty);
}

/** Lines less the bill discount plus charges, as the server will compute it (an estimate). */
export function receiptTotal(
  lines: readonly ReceiptLine[],
  discount: Paisa | null,
  charges: Paisa | null,
): { subtotal: Paisa; total: Paisa } {
  const subtotal = addPaisa(
    paisa(0),
    ...lines.map(lineTotalOfReceipt).filter((value): value is Paisa => value !== null),
  );
  return {
    subtotal,
    total: addPaisa(subtractPaisa(subtotal, discount ?? paisa(0)), charges ?? paisa(0)),
  };
}

/** Problems before sending, keyed `<field>-<line key>` like the server's field paths. */
export function receiptLineErrors(lines: readonly ReceiptLine[]): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const line of lines) {
    if (line.qty === null || line.qty <= 0) errors[`qtyMilli-${line.key}`] = "Enter a quantity";
    if (line.cost === null)
      errors[`costPaisa-${line.key}`] =
        line.costMode === "unit" ? "Enter the unit cost" : "Enter the line total";
    const total = lineTotalOfReceipt(line);
    if (line.vat !== null && total !== null && line.vat > total)
      errors[`vatPaisa-${line.key}`] = "More than the line total";
    if (line.trackExpiry && !line.expiryDate)
      errors[`expiryDate-${line.key}`] = "This product needs an expiry date";
    if (line.expiryDate && line.manufactureDate && line.manufactureDate > line.expiryDate)
      errors[`expiryDate-${line.key}`] = "Before the manufacture date";
  }
  return errors;
}

export function receiptLineBody(line: ReceiptLine) {
  return {
    variantId: line.item.variantId,
    purchaseOrderItemId: line.purchaseOrderItemId,
    qtyMilli: line.qty ?? 0,
    freeQtyMilli: line.freeQty ?? 0,
    ...(line.costMode === "unit"
      ? { costPaisa: line.cost ?? 0 }
      : { lineTotalPaisa: line.cost ?? 0 }),
    vatPaisa: line.vat ?? 0,
    mrpPaisa: line.mrp,
    batchNo: line.batchNo.trim() || null,
    expiryDate: line.expiryDate || null,
    manufactureDate: line.manufactureDate || null,
  };
}

/** The open lines of an approved order as receipt lines: what is still to come, at the order cost. */
export function receiptLinesFromOrder(
  order: PurchaseOrderDto,
  allowsFraction: (unitCode: string) => boolean,
): ReceiptLine[] {
  return order.lines
    .filter((line) => line.qtyMilli > line.receivedMilli)
    .map((line) => ({
      key: newLineKey(),
      item: {
        variantId: line.variant.id,
        sku: line.variant.sku,
        name: itemName(line.variant),
        unitCode: line.variant.unitCode,
        allowsFraction: allowsFraction(line.variant.unitCode),
      },
      trackExpiry: line.variant.trackExpiry,
      purchaseOrderItemId: line.id,
      openMilli: line.qtyMilli - line.receivedMilli,
      ...blank,
      qty: milliQty(line.qtyMilli - line.receivedMilli),
      cost: line.costPaisa === undefined ? null : paisa(line.costPaisa),
    }));
}

/** A saved draft line back in the editor; a total that is not cost × quantity stays a total. */
export function receiptLineOf(
  line: GoodsReceiptLineDto,
  allowsFraction: (unitCode: string) => boolean,
  openMilli: number | null,
): ReceiptLine {
  const unit = line.costPaisa ?? null;
  const total = line.lineTotalPaisa ?? null;
  const typedTotal =
    total !== null && (unit === null || lineAmount(paisa(unit), milliQty(line.qtyMilli)) !== total);
  return {
    key: line.id,
    item: {
      variantId: line.variant.id,
      sku: line.variant.sku,
      name: itemName(line.variant),
      unitCode: line.variant.unitCode,
      allowsFraction: allowsFraction(line.variant.unitCode),
    },
    trackExpiry: line.variant.trackExpiry,
    purchaseOrderItemId: line.purchaseOrderItemId,
    openMilli,
    qty: milliQty(line.qtyMilli),
    freeQty: milliQty(line.freeQtyMilli),
    costMode: typedTotal ? "total" : "unit",
    cost: typedTotal ? paisa(total) : unit === null ? null : paisa(unit),
    vat: paisa(line.vatPaisa ?? 0),
    mrp: line.mrpPaisa === null ? null : paisa(line.mrpPaisa),
    batchNo: line.batchNo ?? "",
    expiryDate: line.expiryDate ?? "",
    manufactureDate: line.manufactureDate ?? "",
  };
}

/** Field paths from the server (`lines.2.expiryDate`) as editor error keys. */
export function serverReceiptErrors(
  error: unknown,
  lines: readonly { key: string }[],
): Record<string, string> {
  if (!(error instanceof ApiError)) return {};
  const errors: Record<string, string> = {};
  for (const issue of error.fieldErrors) {
    const match = /^lines\.(\d+)\.(\w+)/.exec(issue.path);
    const line = match ? lines[Number(match[1])] : undefined;
    if (match && line) {
      const field = match[2] === "lineTotalPaisa" ? "costPaisa" : (match[2] ?? "qtyMilli");
      errors[`${field}-${line.key}`] = issue.message;
    } else errors[issue.path || "form"] = issue.message;
  }
  return errors;
}

function Small({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  error?: string | undefined;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        {label}
      </label>
      {children}
      {error ? (
        <span role="alert" className="text-xs font-medium text-destructive-strong">
          {error}
        </span>
      ) : hint ? (
        <span className="text-xs text-muted-foreground">{hint}</span>
      ) : null}
    </div>
  );
}

function LineCard({
  line,
  onChange,
  onRemove,
  onSplit,
  errors,
  onError,
  disabled,
  noVat,
}: {
  line: ReceiptLine;
  onChange: (line: ReceiptLine) => void;
  onRemove: () => void;
  onSplit: () => void;
  errors: Readonly<Record<string, string>>;
  onError: (key: string, message: string) => void;
  disabled?: boolean;
  noVat?: boolean;
}) {
  const base = useId();
  const id = (field: string) => `${base}-${field}`;
  const err = (field: string) => errors[`${field}-${line.key}`] || undefined;
  const set = (field: string, patch: Partial<ReceiptLine>) => {
    onError(`${field}-${line.key}`, "");
    onChange({ ...line, ...patch });
  };
  const total = lineTotalOfReceipt(line);
  const unit = line.item.unitCode;
  const over = line.openMilli !== null && line.qty !== null && line.qty > line.openMilli;

  return (
    <li className="flex flex-col gap-3 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-medium">{line.item.name}</span>
          <span className="font-mono text-xs text-muted-foreground">{line.item.sku}</span>
          {line.openMilli !== null ? (
            <span
              className={over ? "text-xs text-warning-strong" : "text-xs text-muted-foreground"}
            >
              Open on the order: <Qty value={milliQty(line.openMilli)} unit={unit} />
              {over ? " — more than ordered arrived" : ""}
            </span>
          ) : line.purchaseOrderItemId === null ? (
            <span className="text-xs text-muted-foreground">Not on the order</span>
          ) : null}
        </div>
        <div className="flex shrink-0 gap-1">
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Receive ${line.item.sku} in another batch`}
            title="Another batch"
            disabled={disabled}
            onClick={onSplit}
          >
            <CopyPlus aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Remove ${line.item.sku} line`}
            disabled={disabled}
            onClick={onRemove}
          >
            <Trash2 aria-hidden />
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-x-2 gap-y-3 sm:grid-cols-3 lg:grid-cols-5">
        <Small id={id("qty")} label={`Received (${unit})`} error={err("qtyMilli")}>
          <QtyInput
            id={id("qty")}
            aria-invalid={err("qtyMilli") ? true : undefined}
            value={line.qty}
            onChange={(qty) => set("qtyMilli", { qty })}
            onInputError={(message) => onError(`qtyMilli-${line.key}`, message ?? "")}
            unit={unit}
            allowsFraction={line.item.allowsFraction}
            disabled={disabled}
          />
        </Small>
        <Small id={id("free")} label={`Free (${unit})`} error={err("freeQtyMilli")}>
          <QtyInput
            id={id("free")}
            value={line.freeQty}
            onChange={(freeQty) => set("freeQtyMilli", { freeQty })}
            onInputError={(message) => onError(`freeQtyMilli-${line.key}`, message ?? "")}
            unit={unit}
            allowsFraction={line.item.allowsFraction}
            disabled={disabled}
          />
        </Small>
        <Small id={id("cost-mode")} label="Cost entered as">
          <SelectControl
            id={id("cost-mode")}
            value={line.costMode}
            onChange={(value) => set("costPaisa", { costMode: value as CostMode, cost: null })}
            placeholder="Cost"
            options={[
              { value: "unit", label: `Per ${unit}` },
              { value: "total", label: "Line total" },
            ]}
            disabled={disabled}
          />
        </Small>
        <Small
          id={id("cost")}
          label={line.costMode === "unit" ? `Cost per ${unit}` : "Line total"}
          error={err("costPaisa")}
          hint={
            line.costMode === "total" && line.cost !== null && line.qty ? (
              <>
                = <Money value={unitCostOf(line.cost, line.qty)} />/{unit}
              </>
            ) : line.costMode === "unit" && total !== null ? (
              <>
                Total <Money value={total} />
              </>
            ) : null
          }
        >
          <MoneyInput
            id={id("cost")}
            aria-invalid={err("costPaisa") ? true : undefined}
            value={line.cost}
            onChange={(cost) => set("costPaisa", { cost })}
            onInputError={(message) => onError(`costPaisa-${line.key}`, message ?? "")}
            disabled={disabled}
          />
        </Small>
        {noVat ? null : (
          <Small id={id("vat")} label="VAT in the line" error={err("vatPaisa")}>
            <MoneyInput
              id={id("vat")}
              aria-invalid={err("vatPaisa") ? true : undefined}
              value={line.vat}
              onChange={(vat) => set("vatPaisa", { vat })}
              onInputError={(message) => onError(`vatPaisa-${line.key}`, message ?? "")}
              disabled={disabled}
            />
          </Small>
        )}
        <Small id={id("mrp")} label="MRP on the pack" error={err("mrpPaisa")}>
          <MoneyInput
            id={id("mrp")}
            aria-invalid={err("mrpPaisa") ? true : undefined}
            value={line.mrp}
            onChange={(mrp) => set("mrpPaisa", { mrp })}
            onInputError={(message) => onError(`mrpPaisa-${line.key}`, message ?? "")}
            disabled={disabled}
          />
        </Small>
        <Small id={id("batch")} label="Batch no." error={err("batchNo")}>
          <Input
            id={id("batch")}
            value={line.batchNo}
            onChange={(event) => set("batchNo", { batchNo: event.target.value })}
            maxLength={40}
            disabled={disabled}
          />
        </Small>
        <Small
          id={id("expiry")}
          label={line.trackExpiry ? "Expiry date *" : "Expiry date"}
          error={err("expiryDate")}
        >
          <Input
            id={id("expiry")}
            type="date"
            value={line.expiryDate}
            onChange={(event) => set("expiryDate", { expiryDate: event.target.value })}
            aria-invalid={err("expiryDate") ? true : undefined}
            aria-required={line.trackExpiry ? true : undefined}
            disabled={disabled}
          />
        </Small>
        <Small id={id("mfg")} label="Made on" error={err("manufactureDate")}>
          <Input
            id={id("mfg")}
            type="date"
            value={line.manufactureDate}
            onChange={(event) => set("manufactureDate", { manufactureDate: event.target.value })}
            disabled={disabled}
          />
        </Small>
      </div>
    </li>
  );
}

/**
 * The lines of a goods receipt (PUR-05). Scan to receive: scanning an item already on the list
 * adds what the barcode holds (one piece, or a whole pack) to its last line; a new item gets a
 * line. "Another batch" splits a delivery of one product into batches with their own expiry.
 */
/** A scan or a pick, with what a GS1 code carried (batch, dates, count). */
type ReceivePick = CatalogSearchResultDto & { readonly gs1?: ResolvedScanDto["gs1"] };

/**
 * CAT-24: reads a scan on the server (GS1 DataMatrix, QR, GS1-128 or a plain barcode) and
 * returns the SKU with its batch and dates; falls back to the catalog search.
 */
export async function receiveScan(code: string): Promise<ReceivePick | null> {
  try {
    const resolved = await api.post<ResolvedScanDto>("/catalog/scan", { code });
    if (resolved.match) return { ...resolved.match, gs1: resolved.gs1 };
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 404) throw error;
  }
  return (await searchCatalog(code))[0] ?? null;
}

/** A line for a GS1 scan carries its batch and dates; the quantity is its count, else one pack. */
export function lineFromScan(
  pick: ReceivePick,
): Pick<ReceiptLine, "batchNo" | "expiryDate" | "manufactureDate" | "qty"> {
  const step = pick.packQtyMilli > 0 ? pick.packQtyMilli : 1000;
  const gs1 = pick.gs1;
  return {
    batchNo: gs1?.batch ?? "",
    expiryDate: gs1?.expiryDate ?? gs1?.bestBeforeDate ?? "",
    manufactureDate: gs1?.productionDate ?? "",
    qty: milliQty(gs1?.count && gs1.count > 0 ? gs1.count * 1000 : step),
  };
}

export function ReceiptLinesEditor({
  lines,
  onChange,
  errors,
  onError,
  onlyLinked,
  disabled,
  noVat,
}: {
  lines: readonly ReceiptLine[];
  onChange: (lines: ReceiptLine[]) => void;
  errors: Readonly<Record<string, string>>;
  onError: (key: string, message: string) => void;
  /** Against an order: whether a product not on it is linked to nothing (shown as such). */
  onlyLinked?: boolean;
  disabled?: boolean;
  /** Consignment goods come without VAT (SRM-09): the line VAT field is not offered. */
  noVat?: boolean;
}) {
  const [lastScan, setLastScan] = useState<string | null>(null);

  const add = (result: ReceivePick | null) => {
    if (!result) return;
    const scanned = lineFromScan(result);
    const step = milliQty(scanned.qty ?? 1000);
    // A GS1 scan names its batch: it adds to the line of that batch, or starts one.
    const existing = lines.findLast(
      (line) =>
        line.item.variantId === result.variantId &&
        (!result.gs1?.batch || line.batchNo.trim() === result.gs1.batch),
    );
    if (existing) {
      onError(`qtyMilli-${existing.key}`, "");
      onChange(
        lines.map((line) =>
          line.key === existing.key ? { ...line, qty: milliQty((line.qty ?? 0) + step) } : line,
        ),
      );
      setLastScan(
        `${result.sku}${result.gs1?.batch ? ` batch ${result.gs1.batch}` : ""} +${formatQty(step)}`,
      );
      return;
    }
    if (onlyLinked) toast.warning(`${result.sku} is not on the order; it is received unlinked`);
    onChange([
      ...lines,
      {
        key: newLineKey(),
        item: itemRefOf(result),
        trackExpiry: null,
        purchaseOrderItemId: null,
        openMilli: null,
        ...blank,
        ...scanned,
        qty: step,
        cost: null,
      },
    ]);
    setLastScan(
      `${result.sku} added${result.gs1?.batch ? ` · batch ${result.gs1.batch}` : ""}${scanned.expiryDate ? ` · expires ${scanned.expiryDate}` : ""}`,
    );
  };

  const { subtotal } = receiptTotal(lines, null, null);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="grn-add" className="text-sm font-medium">
          Scan or search to receive
        </label>
        <EntityPicker<ReceivePick>
          id="grn-add"
          value={null}
          onChange={add}
          search={searchCatalog}
          onScan={receiveScan}
          getKey={(result) => result.variantId}
          renderOption={(result) => (
            <span className="flex min-w-0 flex-col">
              <span className="truncate">{searchResultName(result)}</span>
              <span className="font-mono text-xs text-muted-foreground">{result.sku}</span>
            </span>
          )}
          renderValue={(result) => searchResultName(result)}
          placeholder="Scan a barcode or search"
          queryKey={["catalog", "search"]}
          disabled={disabled}
        />
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {lastScan ??
            "Each scan of an item already listed adds one unit (or one pack) to it. GS1 codes fill in the batch and dates."}
        </p>
        {errors.lines ? (
          <p role="alert" className="text-xs font-medium text-destructive-strong">
            {errors.lines}
          </p>
        ) : null}
      </div>
      {lines.length > 0 ? (
        <>
          <ul className="flex flex-col divide-y rounded-md border" aria-label="Receipt lines">
            {lines.map((line, index) => (
              <LineCard
                key={line.key}
                line={line}
                noVat={noVat}
                onChange={(next) =>
                  onChange(lines.map((entry) => (entry.key === line.key ? next : entry)))
                }
                onRemove={() => onChange(lines.filter((entry) => entry.key !== line.key))}
                onSplit={() =>
                  onChange([
                    ...lines.slice(0, index + 1),
                    {
                      ...line,
                      key: newLineKey(),
                      openMilli: null,
                      qty: null,
                      freeQty: milliQty(0),
                      batchNo: "",
                      expiryDate: "",
                      manufactureDate: "",
                      vat: paisa(0),
                      ...(line.costMode === "total" ? { cost: null } : {}),
                    },
                    ...lines.slice(index + 1),
                  ])
                }
                errors={errors}
                onError={onError}
                disabled={disabled}
              />
            ))}
          </ul>
          <p className="flex items-baseline justify-end gap-2 text-sm">
            <span className="text-muted-foreground">
              {lines.length} line{lines.length === 1 ? "" : "s"} · lines total
            </span>
            <Money value={subtotal} className="font-semibold" />
          </p>
        </>
      ) : null}
    </div>
  );
}
