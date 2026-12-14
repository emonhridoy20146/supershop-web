"use client";

import type { CatalogSearchResultDto, MilliQty } from "@supershop/shared";
import { Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { EntityPicker, CREATE_PRODUCT } from "@/components/entity-picker";
import { QtyInput } from "@/components/qty-input";
import { Button } from "@/components/ui/button";
import { searchCatalog } from "@/features/suppliers/api";

/** What a line needs to know about its item, from a search result or a saved document line. */
export interface ItemRef {
  readonly variantId: string;
  readonly sku: string;
  readonly name: string;
  readonly unitCode: string;
  readonly allowsFraction: boolean;
}

export interface ItemLine {
  readonly key: string;
  readonly item: ItemRef;
  readonly qty: MilliQty | null;
}

export function searchResultName(item: CatalogSearchResultDto): string {
  return item.variantName && item.variantName !== item.productName
    ? `${item.productName} · ${item.variantName}`
    : item.productName;
}

export function itemRefOf(item: CatalogSearchResultDto): ItemRef {
  return {
    variantId: item.variantId,
    sku: item.sku,
    name: searchResultName(item),
    unitCode: item.unitCode,
    // Pieces are counted whole; weighed and measured goods take decimals (07 §2).
    allowsFraction: item.saleType !== "piece",
  };
}

/** Problems with entered quantities, keyed `qty-<variantId>`; empty when every line is valid. */
export function lineErrors(lines: readonly ItemLine[]): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const line of lines)
    if (line.qty === null || line.qty <= 0) errors[`qty-${line.key}`] = "Enter a quantity";
  return errors;
}

/**
 * Items with a quantity each, added by search or barcode scan (05 §6 EntityPicker). Used by stock
 * moves, transfers, adjustments and repacks. A scan of an item already listed adds nothing.
 */
export function LineItemsEditor({
  id,
  label,
  lines,
  onChange,
  errors,
  onError,
  extra,
  disabled,
}: {
  id: string;
  label: string;
  lines: readonly ItemLine[];
  onChange: (lines: ItemLine[]) => void;
  errors: Readonly<Record<string, string>>;
  onError: (key: string, message: string) => void;
  /** Something more per line (a reason, a direction). */
  extra?: (line: ItemLine) => ReactNode;
  disabled?: boolean;
}) {
  const add = (item: CatalogSearchResultDto | null) => {
    if (!item) return;
    if (lines.some((line) => line.item.variantId === item.variantId)) {
      toast.info(`${item.sku} is already on the list`);
      return;
    }
    onChange([...lines, { key: item.variantId, item: itemRefOf(item), qty: null }]);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <EntityPicker<CatalogSearchResultDto>
          create={CREATE_PRODUCT}
          id={id}
          value={null}
          onChange={add}
          search={searchCatalog}
          onScan={async (code) => (await searchCatalog(code))[0] ?? null}
          getKey={(item) => item.variantId}
          renderOption={(item) => (
            <span className="flex min-w-0 flex-col">
              <span className="truncate">{searchResultName(item)}</span>
              <span className="font-mono text-xs text-muted-foreground">{item.sku}</span>
            </span>
          )}
          renderValue={(item) => searchResultName(item)}
          placeholder="Search or scan to add an item"
          queryKey={["catalog", "search"]}
          disabled={disabled}
        />
        {errors.lines ? (
          <p role="alert" className="text-xs font-medium text-destructive-strong">
            {errors.lines}
          </p>
        ) : null}
      </div>
      {lines.length > 0 ? (
        <ul className="flex flex-col divide-y rounded-md border" aria-label={label}>
          {lines.map((line) => {
            const error = errors[`qty-${line.key}`];
            return (
              <li key={line.key} className="flex flex-wrap items-start gap-2 p-2">
                <span className="flex min-w-0 flex-1 basis-40 flex-col">
                  <span className="truncate text-sm font-medium">{line.item.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">{line.item.sku}</span>
                </span>
                {extra ? extra(line) : null}
                <div className="flex w-36 flex-col gap-0.5">
                  <QtyInput
                    aria-label={`Quantity of ${line.item.sku}`}
                    aria-invalid={error ? true : undefined}
                    value={line.qty}
                    onChange={(qty) => {
                      onError(`qty-${line.key}`, "");
                      onChange(
                        lines.map((item) => (item.key === line.key ? { ...item, qty } : item)),
                      );
                    }}
                    onInputError={(message) => onError(`qty-${line.key}`, message ?? "")}
                    unit={line.item.unitCode}
                    allowsFraction={line.item.allowsFraction}
                    disabled={disabled}
                  />
                  {error ? (
                    <span role="alert" className="text-xs font-medium text-destructive-strong">
                      {error}
                    </span>
                  ) : null}
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove ${line.item.sku}`}
                  disabled={disabled}
                  onClick={() => onChange(lines.filter((item) => item.key !== line.key))}
                >
                  <Trash2 aria-hidden />
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
