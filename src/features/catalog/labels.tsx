"use client";

import {
  formatBDT,
  formatQty,
  milliQty,
  paisa,
  type CatalogSearchResultDto,
  type GoodsReceiptDto,
  type RepackLabelDto,
  type ProductionLabelDto,
  type VariantDto,
  type VariantStockDto,
} from "@supershop/shared";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Printer, Tags, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { BarcodeSvg } from "@/components/barcode-svg";
import { EntityPicker, CREATE_PRODUCT } from "@/components/entity-picker";
import { PageHeader } from "@/components/page-header";
import { PrintRoot } from "@/components/print-root";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSession } from "@/features/auth/session";
import { searchResultName } from "@/features/inventory/line-items";
import { inventoryKeys } from "@/features/inventory/api";
import { itemName } from "@/features/inventory/item-name";
import { SelectControl } from "@/features/settings/form-controls";
import { searchCatalog } from "@/features/suppliers/api";
import { RasterText } from "@/components/raster-text";
import { ApiError, api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import {
  choiceFromValue,
  choiceValue,
  defaultExpiryChoice,
  resolveExpiry,
  type ExpiryChoice,
  type LabelExpiry,
} from "./label-expiry";

type LabelKind = "shelf" | "barcode" | "repack";

interface Template {
  readonly label: string;
  readonly kind: LabelKind;
  /** CSS `@page` size and margin. */
  readonly page: string;
  readonly margin: string;
  /** Labels per printed page (1 on thermal rolls). */
  readonly perPage: number;
  readonly sheetClass: string;
  readonly labelClass: string;
}

/** Label stock sold in Bangladesh: A4 sheets for laser printers, rolls for thermal printers. */
export const TEMPLATES = {
  "shelf-a4": {
    label: "Shelf labels · A4 sheet 3 × 7 (63.5 × 38.1 mm)",
    kind: "shelf",
    page: "A4",
    margin: "15mm 7mm",
    perPage: 21,
    sheetClass: "grid grid-cols-[repeat(3,63.5mm)] auto-rows-[38.1mm] gap-x-[2.5mm]",
    labelClass: "w-[63.5mm] h-[38.1mm]",
  },
  "shelf-thermal": {
    label: "Shelf labels · thermal roll 60 × 40 mm",
    kind: "shelf",
    page: "60mm 40mm",
    margin: "0",
    perPage: 1,
    sheetClass: "",
    labelClass: "w-[60mm] h-[40mm]",
  },
  "barcode-a4": {
    label: "Barcode labels · A4 sheet 4 × 10 (48.5 × 25.4 mm)",
    kind: "barcode",
    page: "A4",
    margin: "21mm 8mm",
    perPage: 40,
    sheetClass: "grid grid-cols-[repeat(4,48.5mm)] auto-rows-[25.4mm]",
    labelClass: "w-[48.5mm] h-[25.4mm]",
  },
  "barcode-thermal": {
    label: "Barcode labels · thermal roll 50 × 25 mm",
    kind: "barcode",
    page: "50mm 25mm",
    margin: "0",
    perPage: 1,
    sheetClass: "",
    labelClass: "w-[50mm] h-[25mm]",
  },
  "repack-thermal": {
    label: "Repack labels · thermal roll 60 × 40 mm",
    kind: "repack",
    page: "60mm 40mm",
    margin: "0",
    perPage: 1,
    sheetClass: "",
    labelClass: "w-[60mm] h-[40mm]",
  },
  "repack-a4": {
    label: "Repack labels · A4 sheet 3 × 7 (63.5 × 38.1 mm)",
    kind: "repack",
    page: "A4",
    margin: "15mm 7mm",
    perPage: 21,
    sheetClass: "grid grid-cols-[repeat(3,63.5mm)] auto-rows-[38.1mm] gap-x-[2.5mm]",
    labelClass: "w-[63.5mm] h-[38.1mm]",
  },
} as const satisfies Record<string, Template>;
export type TemplateId = keyof typeof TEMPLATES;

/** Bangla names are drawn at these sizes (CSS px ≈ 8 pt and 6.5 pt) and printed as pictures. */
const BN_SHELF_PX = 11;
const BN_SMALL_PX = 9;

/** At most this many labels per print, to keep the page responsive. */
export const MAX_LABELS = 2000;

export interface ShelfLabelData {
  readonly key: string;
  readonly name: string;
  /** 7.X2 (D-162): printed under the name as a picture. */
  readonly nameBn: string | null;
  readonly sku: string;
  readonly unitCode: string;
  readonly pricePaisa: number;
  readonly mrpPaisa: number | null;
  readonly barcode: string;
  /** CAT-12: the batch's expiry when the "Expiry date" option is on; null prints nothing. */
  readonly expiry: LabelExpiry | null;
}

/** The code printed for a variant: its primary single-unit barcode, else any, else the SKU. */
export function labelBarcode(variant: Pick<VariantDto, "barcodes" | "sku">): string {
  const active = variant.barcodes.filter((barcode) => barcode.isActive);
  const single = active.filter((barcode) => barcode.packId === null);
  return (
    single.find((barcode) => barcode.isPrimary)?.code ??
    single[0]?.code ??
    active[0]?.code ??
    variant.sku
  );
}

/** Each label repeated by its copies, cut into printed pages. */
export function paginate<T>(
  labels: readonly { item: T; copies: number }[],
  perPage: number,
): T[][] {
  const flat = labels.flatMap(({ item, copies }) => Array.from({ length: copies }, () => item));
  const pages: T[][] = [];
  for (let index = 0; index < flat.length; index += perPage)
    pages.push(flat.slice(index, index + perPage));
  return pages;
}

function ShelfLabel({ data, branchCode }: { data: ShelfLabelData; branchCode: string }) {
  const showMrp = data.mrpPaisa !== null && data.mrpPaisa > data.pricePaisa;
  return (
    <div className="flex h-full flex-col gap-[0.5mm] overflow-hidden p-[2mm] text-ink">
      <p className="line-clamp-2 text-[8pt] font-semibold leading-tight">{data.name}</p>
      {data.nameBn ? (
        <RasterText text={data.nameBn} sizePx={BN_SHELF_PX} className="h-[9pt]" />
      ) : null}
      <div className="flex items-baseline justify-between gap-[1mm]">
        <p className="text-[16pt] font-bold leading-none tabular-nums">
          {formatBDT(paisa(data.pricePaisa))}
        </p>
        <p className="text-[6.5pt]">per {data.unitCode}</p>
      </div>
      {showMrp ? <p className="text-[6.5pt]">MRP {formatBDT(paisa(data.mrpPaisa ?? 0))}</p> : null}
      {data.expiry ? (
        <p className="flex justify-between gap-[1mm] text-[6.5pt]">
          <span className="font-semibold">Use by {formatDate(data.expiry.expiryDate)}</span>
          {data.expiry.batchNo ? <span>Batch {data.expiry.batchNo}</span> : null}
        </p>
      ) : null}
      <BarcodeSvg code={data.barcode} className="min-h-0 flex-1" />
      <p className="flex justify-between font-mono text-[5.5pt]">
        <span>{data.sku}</span>
        <span>{branchCode}</span>
      </p>
    </div>
  );
}

function BarcodeLabel({ data }: { data: ShelfLabelData }) {
  return (
    <div className="flex h-full flex-col gap-[0.5mm] overflow-hidden px-[2mm] py-[1.5mm] text-ink">
      <p className="truncate text-[6.5pt] font-medium leading-tight">{data.name}</p>
      {data.nameBn ? (
        <RasterText text={data.nameBn} sizePx={BN_SMALL_PX} className="h-[7.5pt]" />
      ) : null}
      <BarcodeSvg code={data.barcode} className="min-h-0 flex-1" />
      <p className="text-center text-[8pt] font-bold leading-none tabular-nums">
        {formatBDT(paisa(data.pricePaisa))}
      </p>
      {data.expiry ? (
        <p className="truncate text-center text-[5.5pt] font-semibold leading-none">
          Use by {formatDate(data.expiry.expiryDate)}
          {data.expiry.batchNo ? ` · ${data.expiry.batchNo}` : ""}
        </p>
      ) : null}
    </div>
  );
}

function RepackLabel({ data }: { data: RepackLabelDto | ProductionLabelDto }) {
  const name =
    data.variantName && data.variantName !== data.productName
      ? `${data.productName} · ${data.variantName}`
      : data.productName;
  return (
    <div className="flex h-full flex-col gap-[0.4mm] overflow-hidden p-[1.8mm] text-[6pt] leading-tight text-ink">
      <p className="line-clamp-2 text-[8pt] font-semibold">{name}</p>
      {data.productNameBn ? (
        <RasterText text={data.productNameBn} sizePx={BN_SHELF_PX} className="h-[9pt]" />
      ) : null}
      <p className="flex justify-between gap-[1mm]">
        <span>
          Net {formatQty(milliQty(data.netQuantity.qtyMilli))} {data.netQuantity.unitCode}
        </span>
        <span className="text-[9pt] font-bold tabular-nums">
          MRP {formatBDT(paisa(data.mrpPaisa))}
        </span>
      </p>
      <p className="flex justify-between gap-[1mm]">
        <span>
          {"ingredients" in data ? "Made" : "Packed"} {formatDate(data.packDate)}
        </span>
        <span className="font-semibold">Use by {formatDate(data.expiryDate)}</span>
      </p>
      <p className="flex justify-between gap-[1mm]">
        <span>BFSA reg. {data.registrationNo}</span>
        {data.batchNo ? <span>Batch {data.batchNo}</span> : null}
      </p>
      {"ingredients" in data && data.ingredients.length > 0 ? (
        <p className="line-clamp-2 text-[5pt]">Ingredients: {data.ingredients.join(", ")}</p>
      ) : null}
      <p className="line-clamp-2 text-[5pt]">
        {"ingredients" in data ? "Made" : "Packed"} by {data.packer.name}, {data.packer.address}
      </p>
      {data.barcode ? <BarcodeSvg code={data.barcode} className="min-h-0 flex-1" /> : null}
    </div>
  );
}

/** Printed pages of labels: grids on A4 sheets, one label per page on thermal rolls. */
function Sheets({
  template,
  pages,
  render,
  screen,
}: {
  template: Template;
  pages: readonly unknown[][];
  render: (item: unknown, index: number) => ReactNode;
  screen?: boolean;
}) {
  return (
    <>
      {pages.map((page, pageIndex) => (
        <div
          key={pageIndex}
          className={cn(
            "bg-paper text-ink break-after-page",
            template.sheetClass,
            screen && template.perPage > 1 && "w-[210mm] p-[7mm] shadow-sm",
            screen && template.perPage === 1 && "border",
          )}
        >
          {page.map((item, index) => (
            <div
              key={index}
              className={cn(
                template.labelClass,
                "overflow-hidden",
                screen && template.perPage > 1 && "outline-1 outline-dashed outline-border",
              )}
            >
              {render(item, index)}
            </div>
          ))}
        </div>
      ))}
    </>
  );
}

function Preview({
  template,
  pages,
  render,
}: {
  template: Template;
  pages: readonly unknown[][];
  render: (item: unknown, index: number) => ReactNode;
}) {
  const shown = template.perPage === 1 ? [pages.slice(0, 12).flat()] : pages.slice(0, 2);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">
        {pages.flat().length.toLocaleString("en-US")} label
        {pages.flat().length === 1 ? "" : "s"}
        {template.perPage > 1
          ? ` on ${pages.length} sheet${pages.length === 1 ? "" : "s"}${pages.length > 2 ? " (first 2 shown)" : ""}`
          : pages.length > 12
            ? " (first 12 shown)"
            : ""}
      </p>
      <div className="overflow-auto rounded-lg border bg-muted p-4">
        {template.perPage > 1 ? (
          <div className="flex flex-col gap-4">
            <Sheets template={template} pages={shown} render={render} screen />
          </div>
        ) : (
          <div className="flex flex-wrap gap-3">
            {shown[0]?.map((item, index) => (
              <div key={index} className={cn(template.labelClass, "border bg-paper")}>
                {render(item, index)}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function CopiesInput({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (value: number) => void;
  label: string;
}) {
  return (
    <Input
      aria-label={label}
      inputMode="numeric"
      value={String(value)}
      onChange={(event) => {
        const digits = event.target.value.replace(/\D/g, "").slice(0, 3);
        onChange(digits === "" ? 0 : Number(digits));
      }}
      className="w-20 text-right tabular-nums"
    />
  );
}

interface LabelPick {
  readonly key: string;
  readonly variantId: string;
  readonly name: string;
  readonly sku: string;
  readonly unitCode: string;
  readonly copies: number;
  /** The batch that came in on the goods receipt this label is for. */
  readonly received: LabelExpiry | null;
  /** From the receipt line; null until the branch stock says. */
  readonly trackExpiry: boolean | null;
  /** The cashier's choice; null keeps the default (receipt batch, else FEFO). */
  readonly expiry: ExpiryChoice | null;
}

function PrintBar({
  total,
  onPrint,
  disabled,
}: {
  total: number;
  onPrint: () => void;
  disabled: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {total > MAX_LABELS ? (
        <p role="alert" className="text-sm font-medium text-destructive-strong">
          Print at most {MAX_LABELS.toLocaleString("en-US")} labels at a time.
        </p>
      ) : null}
      <Button onClick={onPrint} disabled={disabled || total === 0 || total > MAX_LABELS}>
        <Printer aria-hidden />
        Print {total > 0 ? `${total.toLocaleString("en-US")} label${total === 1 ? "" : "s"}` : ""}
      </Button>
    </div>
  );
}

/** CAT-12: shelf and barcode labels for chosen products, from a search or a goods receipt. */
function ProductLabels({ initial }: { initial: LabelPick[] }) {
  const { activeBranch } = useSession();
  const [picks, setPicks] = useState<LabelPick[]>(initial);
  const [templateId, setTemplateId] = useState<TemplateId>("shelf-a4");
  // Off by default so price-only shelf labels stay clean; on for goods just received.
  const [withExpiry, setWithExpiry] = useState(() => initial.some((pick) => pick.received));
  const template: Template = TEMPLATES[templateId];
  const variants = useQueries({
    queries: picks.map((pick) => ({
      queryKey: ["products", "variant", pick.variantId, activeBranch?.id ?? null],
      queryFn: () => api.get<VariantDto>(`/variants/${pick.variantId}`),
      staleTime: 60_000,
    })),
  });
  // Expiry belongs to a batch: the branch's batches with stock, first expiry first (FEFO).
  const stock = useQueries({
    queries: picks.map((pick) => ({
      queryKey: inventoryKeys.variant(pick.variantId, activeBranch?.id ?? null),
      queryFn: () =>
        api.get<VariantStockDto>(`/stock/variants/${pick.variantId}`, {
          query: activeBranch ? { branchId: activeBranch.id } : {},
        }),
      enabled: withExpiry,
      staleTime: 60_000,
      retry: false,
    })),
  });
  const expiryOf = (pick: LabelPick, index: number) => {
    const held = stock[index]?.data;
    const batches = held?.batches ?? [];
    const tracked = held?.variant.trackExpiry ?? pick.trackExpiry;
    const choice = pick.expiry ?? defaultExpiryChoice(batches, pick.received);
    return {
      batches,
      tracked,
      // Without stock access the batch list is unknown: a typed date still works.
      unknown: stock[index]?.isError === true,
      choice,
      printed:
        withExpiry && tracked !== false ? resolveExpiry(choice, batches, pick.received) : null,
    };
  };
  const loading =
    variants.some((result) => result.isPending) ||
    (withExpiry && stock.some((result) => result.isPending));
  const failed = variants.find((result) => result.isError);
  const data: { item: ShelfLabelData; copies: number }[] = picks.flatMap((pick, index) => {
    const variant = variants[index]?.data;
    if (!variant) return [];
    return [
      {
        copies: pick.copies,
        item: {
          key: pick.key,
          name: pick.name,
          nameBn: variant.productNameBn ?? null,
          sku: pick.sku,
          unitCode: pick.unitCode,
          pricePaisa: variant.branch?.effectivePricePaisa ?? variant.pricePaisa,
          mrpPaisa: variant.mrpPaisa,
          barcode: labelBarcode(variant),
          expiry: expiryOf(pick, index).printed,
        },
      },
    ];
  });
  const total = picks.reduce((sum, pick) => sum + pick.copies, 0);
  const pages = paginate(data, template.perPage);
  const branchCode = activeBranch?.code ?? "";
  const render = (item: unknown) =>
    template.kind === "shelf" ? (
      <ShelfLabel data={item as ShelfLabelData} branchCode={branchCode} />
    ) : (
      <BarcodeLabel data={item as ShelfLabelData} />
    );

  const add = (result: CatalogSearchResultDto | null) => {
    if (!result) return;
    if (picks.some((pick) => pick.variantId === result.variantId)) {
      setPicks((all) =>
        all.map((pick) =>
          pick.variantId === result.variantId ? { ...pick, copies: pick.copies + 1 } : pick,
        ),
      );
      toast.info(`${result.sku}: one more label`);
      return;
    }
    setPicks((all) => [
      ...all,
      {
        key: result.variantId,
        variantId: result.variantId,
        name: searchResultName(result),
        sku: result.sku,
        unitCode: result.unitCode,
        copies: 1,
        received: null,
        trackExpiry: null,
        expiry: null,
      },
    ]);
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <Card className="self-start">
        <CardHeader>
          <CardTitle className="text-base">What to print</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="labels-template" className="text-sm font-medium">
              Label stock
            </label>
            <SelectControl
              id="labels-template"
              value={templateId}
              onChange={(value) => setTemplateId(value as TemplateId)}
              placeholder="Choose"
              options={(Object.keys(TEMPLATES) as TemplateId[])
                .filter((id) => TEMPLATES[id].kind !== "repack")
                .map((id) => ({ value: id, label: TEMPLATES[id].label }))}
            />
            <p className="text-xs text-muted-foreground">
              Prices are those of{" "}
              {activeBranch ? `${activeBranch.code} · ${activeBranch.name}` : "the acting branch"}.
            </p>
          </div>
          <div className="flex items-start gap-2">
            <Checkbox
              id="labels-expiry"
              checked={withExpiry}
              onCheckedChange={(value) => setWithExpiry(value === true)}
              aria-describedby="labels-expiry-hint"
            />
            <div className="flex flex-col gap-0.5">
              <Label htmlFor="labels-expiry" className="text-sm font-normal leading-snug">
                Print the expiry date and batch
              </Label>
              <p id="labels-expiry-hint" className="text-xs text-muted-foreground">
                Only on products with expiry tracking. Choose the batch for each product below.
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="labels-add" className="text-sm font-medium">
              Products
            </label>
            <EntityPicker<CatalogSearchResultDto>
              create={CREATE_PRODUCT}
              id="labels-add"
              value={null}
              onChange={add}
              search={searchCatalog}
              onScan={async (code) => (await searchCatalog(code))[0] ?? null}
              getKey={(result) => result.variantId}
              renderOption={(result) => (
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{searchResultName(result)}</span>
                  <span className="font-mono text-xs text-muted-foreground">{result.sku}</span>
                </span>
              )}
              renderValue={(result) => searchResultName(result)}
              placeholder="Search or scan; a scan adds one label"
              queryKey={["catalog", "search"]}
            />
          </div>
          {picks.length > 0 ? (
            <ul className="flex flex-col divide-y rounded-md border" aria-label="Labels to print">
              {picks.map((pick, index) => (
                <li key={pick.key} className="flex flex-col gap-2 p-2">
                  <div className="flex items-center gap-2">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium">{pick.name}</span>
                      <span className="font-mono text-xs text-muted-foreground">{pick.sku}</span>
                    </span>
                    <CopiesInput
                      label={`Labels for ${pick.sku}`}
                      value={pick.copies}
                      onChange={(copies) =>
                        setPicks((all) =>
                          all.map((entry) =>
                            entry.key === pick.key ? { ...entry, copies } : entry,
                          ),
                        )
                      }
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${pick.sku}`}
                      onClick={() =>
                        setPicks((all) => all.filter((entry) => entry.key !== pick.key))
                      }
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                  {withExpiry ? (
                    <ExpiryControl
                      pick={pick}
                      state={expiryOf(pick, index)}
                      unitCode={pick.unitCode}
                      onChange={(expiry) =>
                        setPicks((all) =>
                          all.map((entry) =>
                            entry.key === pick.key ? { ...entry, expiry } : entry,
                          ),
                        )
                      }
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          <PrintBar total={total} onPrint={() => window.print()} disabled={loading} />
        </CardContent>
      </Card>
      <div className="min-w-0">
        {picks.length === 0 ? (
          <EmptyState
            icon={Tags}
            title="No labels yet"
            description="Add products by search or scan, or open this screen from a goods receipt to label what came in."
          />
        ) : failed ? (
          <ErrorState error={failed.error} onRetry={() => void failed.refetch()} />
        ) : loading ? (
          <PageSkeleton />
        ) : (
          <Preview template={template} pages={pages} render={render} />
        )}
      </div>
      {!loading && data.length > 0 ? (
        <PrintRoot page={template.page} margin={template.margin}>
          <Sheets template={template} pages={pages} render={render} />
        </PrintRoot>
      ) : null}
    </div>
  );
}

/** Where one product's expiry date comes from: its batch, a typed date, or none (CAT-12). */
function ExpiryControl({
  pick,
  state,
  unitCode,
  onChange,
}: {
  pick: LabelPick;
  state: {
    batches: VariantStockDto["batches"];
    tracked: boolean | null;
    unknown: boolean;
    choice: ExpiryChoice;
  };
  unitCode: string;
  onChange: (choice: ExpiryChoice) => void;
}) {
  if (state.tracked === false)
    return <p className="text-xs text-muted-foreground">No expiry tracking: no date printed.</p>;
  const id = `labels-expiry-${pick.key}`;
  const typedDate = state.choice.kind === "typed" ? state.choice.date : "";
  const options = [
    ...(pick.received
      ? [
          {
            value: "receipt",
            label: `This receipt${pick.received.batchNo ? ` · batch ${pick.received.batchNo}` : ""} · use by ${formatDate(pick.received.expiryDate)}`,
          },
        ]
      : []),
    ...state.batches
      .filter((batch) => batch.expiryDate !== null)
      .map((batch) => ({
        value: `batch:${batch.id}`,
        label: `${batch.batchNo ? `Batch ${batch.batchNo}` : "No batch no."} · use by ${formatDate(batch.expiryDate ?? "")}${batch.expired ? " (expired)" : ""} · ${formatQty(milliQty(batch.onHandMilli))} ${unitCode}`,
      })),
    { value: "typed", label: "Type a date" },
    { value: "none", label: "No date on this label" },
  ];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="min-w-0 flex-1 basis-48">
        <SelectControl
          id={id}
          ariaLabel={`Expiry date for ${pick.sku}`}
          value={choiceValue(state.choice)}
          onChange={(value) => onChange(choiceFromValue(value, typedDate))}
          placeholder="Choose"
          options={options}
        />
      </div>
      {state.choice.kind === "typed" ? (
        <Input
          type="date"
          aria-label={`Use-by date for ${pick.sku}`}
          value={typedDate}
          onChange={(event) => onChange({ kind: "typed", date: event.target.value })}
          className="w-40"
        />
      ) : null}
      {state.unknown ? (
        <p className="w-full text-xs text-muted-foreground">
          Batches cannot be listed without stock access; type the date.
        </p>
      ) : null}
    </div>
  );
}

function fromReceipt(receipt: GoodsReceiptDto): LabelPick[] {
  return receipt.lines.map((line) => {
    const received = line.qtyMilli + line.freeQtyMilli;
    return {
      key: line.id,
      variantId: line.variant.id,
      name: itemName(line.variant),
      sku: line.variant.sku,
      unitCode: line.variant.unitCode,
      // A label per piece received; one shelf label for goods sold by weight.
      copies: received % 1000 === 0 ? Math.min(received / 1000, 999) : 1,
      received: line.expiryDate ? { expiryDate: line.expiryDate, batchNo: line.batchNo } : null,
      trackExpiry: line.variant.trackExpiry,
      expiry: null,
    };
  });
}

/**
 * CAT-19 / CAT-25 / PRD-02: legal pack labels of a repack or a production order, refused by the
 * API while incomplete.
 */
function PackLabels({ source }: { source: { kind: "repack" | "production"; id: string } }) {
  const labels = useQuery({
    queryKey:
      source.kind === "repack"
        ? ["inventory", "repacks", "labels", source.id]
        : ["production", "orders", "labels", source.id],
    queryFn: () =>
      api.get<(RepackLabelDto | ProductionLabelDto)[]>(
        source.kind === "repack"
          ? `/repacks/${source.id}/labels`
          : `/production/orders/${source.id}/labels`,
      ),
    retry: false,
  });
  const [templateId, setTemplateId] = useState<TemplateId>("repack-thermal");
  const [copies, setCopies] = useState<Record<number, number>>({});
  if (labels.isPending) return <PageSkeleton />;
  if (labels.isError) {
    const error = labels.error;
    const lines =
      error instanceof ApiError &&
      typeof error.details === "object" &&
      error.details !== null &&
      "lines" in error.details &&
      Array.isArray(error.details.lines)
        ? (error.details.lines as {
            lineNo: number;
            sku: string;
            missing?: string[];
            registrationValidUntil?: string;
          }[])
        : null;
    if (!lines) return <ErrorState error={error} onRetry={() => void labels.refetch()} />;
    const names: Record<string, string> = {
      registrationNo: "BFSA registration no.",
      mrpPaisa: "MRP",
      expiryDate: "expiry date (or shelf life)",
      netQuantity: "net quantity",
      packerAddress: "packer address (branch address)",
    };
    return (
      <Alert tone="destructive" title="These labels cannot be printed yet">
        <p>{error.message}.</p>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
          {lines.map((line) => (
            <li key={line.lineNo}>
              <span className="font-mono">{line.sku}</span>:{" "}
              {line.missing
                ? `missing ${line.missing.map((field) => names[field] ?? field).join(", ")}`
                : `registration expired on ${formatDate(line.registrationValidUntil ?? "")}`}
            </li>
          ))}
        </ul>
      </Alert>
    );
  }
  const template: Template = TEMPLATES[templateId];
  const data = labels.data.map((label) => ({
    item: label,
    copies: copies[label.lineNo] ?? label.copies,
  }));
  const total = data.reduce((sum, entry) => sum + entry.copies, 0);
  const pages = paginate(data, template.perPage);
  const render = (item: unknown) => (
    <RepackLabel data={item as RepackLabelDto | ProductionLabelDto} />
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <Card className="self-start">
        <CardHeader>
          <CardTitle className="text-base">
            {source.kind === "repack" ? "Repack labels" : "Production labels"}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="repack-template" className="text-sm font-medium">
              Label stock
            </label>
            <SelectControl
              id="repack-template"
              value={templateId}
              onChange={(value) => setTemplateId(value as TemplateId)}
              placeholder="Choose"
              options={(Object.keys(TEMPLATES) as TemplateId[])
                .filter((id) => TEMPLATES[id].kind === "repack")
                .map((id) => ({ value: id, label: TEMPLATES[id].label }))}
            />
            <p className="text-xs text-muted-foreground">
              One label per pack made; the content is what the law requires (CAT-25)
              {source.kind === "production" ? ", with the ingredients, largest first" : ""}.
            </p>
          </div>
          <ul className="flex flex-col divide-y rounded-md border" aria-label="Labels to print">
            {labels.data.map((label) => (
              <li key={label.lineNo} className="flex items-center gap-2 p-2">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium">{label.productName}</span>
                  <span className="font-mono text-xs text-muted-foreground">{label.sku}</span>
                </span>
                <CopiesInput
                  label={`Labels for ${label.sku}`}
                  value={copies[label.lineNo] ?? label.copies}
                  onChange={(value) => setCopies((all) => ({ ...all, [label.lineNo]: value }))}
                />
              </li>
            ))}
          </ul>
          <PrintBar total={total} onPrint={() => window.print()} disabled={false} />
        </CardContent>
      </Card>
      <div className="min-w-0">
        <Preview template={template} pages={pages} render={render} />
      </div>
      <PrintRoot page={template.page} margin={template.margin}>
        <Sheets template={template} pages={pages} render={render} />
      </PrintRoot>
    </div>
  );
}

export function LabelsScreen({
  receiptId,
  repackId,
  productionOrderId = null,
}: {
  receiptId: string | null;
  repackId: string | null;
  productionOrderId?: string | null;
}) {
  const receipt = useQuery({
    queryKey: ["purchasing", "receipts", "detail", receiptId ?? "none"],
    queryFn: () => api.get<GoodsReceiptDto>(`/goods-receipts/${receiptId ?? ""}`),
    enabled: receiptId !== null,
  });
  const description = productionOrderId
    ? "Legal labels for the goods made by a production order."
    : repackId
      ? "Legal labels for the packs made in a repack."
      : receipt.data
        ? `Labels for what came in on ${receipt.data.number ?? "the draft receipt"} from ${receipt.data.supplier.name}.`
        : "Shelf-edge price labels and barcode stickers, on A4 label sheets or a thermal printer.";
  return (
    <>
      <PageHeader title="Print labels" description={description} />
      {productionOrderId ? (
        <PackLabels source={{ kind: "production", id: productionOrderId }} />
      ) : repackId ? (
        <PackLabels source={{ kind: "repack", id: repackId }} />
      ) : receiptId !== null && receipt.isPending ? (
        <PageSkeleton />
      ) : receiptId !== null && receipt.isError ? (
        <ErrorState error={receipt.error} onRetry={() => void receipt.refetch()} />
      ) : (
        <ProductLabels initial={receipt.data ? fromReceipt(receipt.data) : []} />
      )}
    </>
  );
}
