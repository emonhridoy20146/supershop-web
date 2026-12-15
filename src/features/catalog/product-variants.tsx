"use client";

import {
  barcodeCodeSchema,
  formatQty,
  MILLI,
  milliQty,
  paisa,
  PRODUCT_STATUS_LABELS,
  PRODUCT_STATUSES,
  skuSchema,
  textSchema,
  uuidv7,
  type BarcodeDto,
  type MilliQty,
  type Paisa,
  type ProductDto,
  type ProductStatus,
  type VariantDto,
} from "@supershop/shared";
import {
  Barcode,
  Boxes,
  MoreHorizontal,
  Pencil,
  Plus,
  Scale,
  Star,
  Tags,
  Trash2,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { QtyInput } from "@/components/qty-input";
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
import { PluDetailsDialog } from "@/features/label-scales/plu-details-dialog";
import { errorMessage, isStale } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { formatPercent } from "@/lib/format";
import { useAllUnits, useProductMutation } from "./api";
import { ProductStatusBadge } from "./product-parts";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

type Mutation = ReturnType<typeof useProductMutation>;

/** One request; success closes the dialog with a toast, failure shows the API's words. */
function useRun(mutation: Mutation) {
  const [error, setError] = useState<string | null>(null);
  const run = (request: Parameters<Mutation["mutate"]>[0], success: string, after: () => void) => {
    setError(null);
    mutation.mutate(request, {
      onSuccess: () => {
        toast.success(success);
        after();
      },
      onError: (caught) =>
        setError(
          isStale(caught)
            ? "Someone else changed this product. Close this and open it again."
            : errorMessage(caught),
        ),
    });
  };
  return { error, setError, run };
}

function DialogShell({
  open,
  onOpenChange,
  title,
  description,
  error,
  submitLabel,
  pending,
  onSubmit,
  children,
  destructive,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  error: string | null;
  submitLabel: string;
  pending: boolean;
  onSubmit: () => void;
  children: ReactNode;
  destructive?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>
          <FormError message={error} />
          {children}
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={destructive ? "destructive" : "default"}
              disabled={pending}
              aria-busy={pending}
            >
              {pending ? "Saving…" : submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// Add variant -----------------------------------------------------------------------------------
function AddVariantDialog({
  product,
  open,
  onOpenChange,
}: {
  product: ProductDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const mutation = useProductMutation(product.id);
  const { error, setError, run } = useRun(mutation);
  const [id, setId] = useState(() => uuidv7());
  const [name, setName] = useState("");
  const [sku, setSku] = useState("");
  const [price, setPrice] = useState<Paisa | null>(null);
  const [mrp, setMrp] = useState<Paisa | null>(null);
  const [barcode, setBarcode] = useState("");
  const [generate, setGenerate] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const close = (next: boolean) => {
    if (!next) {
      setName("");
      setSku("");
      setPrice(null);
      setMrp(null);
      setBarcode("");
      setGenerate(false);
      setFieldErrors({});
      setError(null);
      setId(uuidv7());
    }
    onOpenChange(next);
  };

  const submit = () => {
    const problems: Record<string, string> = {};
    const nameCheck = textSchema(120).safeParse(name);
    if (!nameCheck.success) problems.name = nameCheck.error.issues[0]?.message ?? "Enter a name";
    if (sku.trim() && !skuSchema.safeParse(sku).success)
      problems.sku = "Use 2–40 letters, digits, dots, dashes or underscores";
    if (price === null) problems.price = "Enter the selling price";
    if (price !== null && mrp !== null && price > mrp)
      problems.price = "The price cannot be above the MRP";
    if (!generate && barcode.trim()) {
      const check = barcodeCodeSchema.safeParse(barcode);
      if (!check.success) problems.barcode = check.error.issues[0]?.message ?? "Check the barcode";
    }
    setFieldErrors(problems);
    if (Object.keys(problems).length > 0) return;
    run(
      {
        method: "post",
        path: `/products/${product.id}/variants`,
        body: {
          id,
          name: name.trim(),
          ...(sku.trim() ? { sku: sku.trim().toUpperCase() } : {}),
          pricePaisa: price,
          mrpPaisa: mrp,
          barcodes: generate
            ? [{ generate: true, isPrimary: true }]
            : barcode.trim()
              ? [{ code: barcode.trim(), isPrimary: true }]
              : [],
        },
      },
      `Variant ${name.trim()} added`,
      () => close(false),
    );
  };

  return (
    <DialogShell
      open={open}
      onOpenChange={close}
      title="Add variant"
      description="A size, flavour or pack of this product with its own SKU, price and barcode."
      error={error}
      submitLabel="Add variant"
      pending={mutation.isPending}
      onSubmit={submit}
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field id="variant-name" label="Name" required error={fieldErrors.name}>
          <Input
            id="variant-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={120}
            autoComplete="off"
            placeholder="e.g. 1 kg"
            aria-invalid={fieldErrors.name ? true : undefined}
          />
        </Field>
        <Field id="variant-sku" label="SKU" hint="Empty = next number" error={fieldErrors.sku}>
          <Input
            id="variant-sku"
            value={sku}
            onChange={(event) => setSku(event.target.value)}
            maxLength={40}
            autoComplete="off"
            className="font-mono uppercase"
          />
        </Field>
        <Field
          id="variant-price"
          label="Selling price"
          required
          hint="VAT included."
          error={fieldErrors.price}
        >
          <MoneyInput
            id="variant-price"
            value={price}
            onChange={setPrice}
            onInputError={(message) => setFieldErrors((all) => ({ ...all, price: message ?? "" }))}
          />
        </Field>
        <Field id="variant-mrp" label="MRP" hint="Empty for loose goods." error={fieldErrors.mrp}>
          <MoneyInput
            id="variant-mrp"
            value={mrp}
            onChange={setMrp}
            onInputError={(message) => setFieldErrors((all) => ({ ...all, mrp: message ?? "" }))}
          />
        </Field>
      </div>
      <SwitchRow
        id="variant-generate"
        label="Make an in-house barcode"
        description="An EAN-13 starting with 04, for goods without a printed barcode."
        checked={generate}
        onCheckedChange={setGenerate}
      />
      {generate ? null : (
        <Field
          id="variant-barcode"
          label="Printed barcode"
          hint="Optional; scan or type it."
          error={fieldErrors.barcode}
        >
          <Input
            id="variant-barcode"
            value={barcode}
            onChange={(event) => setBarcode(event.target.value)}
            inputMode="numeric"
            autoComplete="off"
            className="font-mono"
          />
        </Field>
      )}
    </DialogShell>
  );
}

// Edit variant ----------------------------------------------------------------------------------
function EditVariantDialog({
  product,
  variant,
  onClose,
}: {
  product: ProductDto;
  variant: VariantDto;
  onClose: () => void;
}) {
  const mutation = useProductMutation(product.id);
  const { error, run } = useRun(mutation);
  const [name, setName] = useState(variant.name);
  const [mrp, setMrp] = useState<Paisa | null>(
    variant.mrpPaisa === null ? null : paisa(variant.mrpPaisa),
  );
  const [mrpError, setMrpError] = useState<string | null>(null);
  const [attributes, setAttributes] = useState(
    Object.entries(variant.attributes)
      .map(([key, value]) => `${key}: ${value}`)
      .join("\n"),
  );
  const [attributesError, setAttributesError] = useState<string | null>(null);
  const [scaleCode, setScaleCode] = useState(variant.scaleCode ?? "");
  const [scaleError, setScaleError] = useState<string | null>(null);
  const tobacco = product.restrictedClass === "tobacco";
  const [contentCount, setContentCount] = useState(
    variant.contentCount == null ? "" : String(variant.contentCount),
  );
  const [countError, setCountError] = useState<string | null>(null);

  const submit = () => {
    const code = scaleCode.trim();
    if (code !== "" && !/^\d{5}$/.test(code)) {
      setScaleError("Use the five digits the scale prints");
      return;
    }
    setScaleError(null);
    const count = contentCount.trim() === "" ? null : Number(contentCount);
    if (count !== null && (!Number.isInteger(count) || count < 1 || count > 10_000)) {
      setCountError("A whole number from 1 to 10,000");
      return;
    }
    setCountError(null);
    const parsed: Record<string, string> = {};
    for (const line of attributes
      .split("\n")
      .map((item) => item.trim())
      .filter(Boolean)) {
      const at = line.indexOf(":");
      if (at <= 0 || at === line.length - 1) {
        setAttributesError("Write one “name: value” per line, e.g. Colour: Red");
        return;
      }
      parsed[line.slice(0, at).trim()] = line.slice(at + 1).trim();
    }
    if (Object.keys(parsed).length > 10) {
      setAttributesError("At most 10 attributes");
      return;
    }
    setAttributesError(null);
    if (mrpError) return;
    const changes: Record<string, unknown> = {};
    if (name.trim() !== variant.name) changes.name = name.trim();
    if (mrp !== variant.mrpPaisa) changes.mrpPaisa = mrp;
    if (JSON.stringify(parsed) !== JSON.stringify(variant.attributes)) changes.attributes = parsed;
    if ((code || null) !== (variant.scaleCode ?? null)) changes.scaleCode = code || null;
    if (count !== (variant.contentCount ?? null)) changes.contentCount = count;
    if (Object.keys(changes).length === 0) {
      onClose();
      return;
    }
    run(
      {
        method: "patch",
        path: `/variants/${variant.id}`,
        body: { ...changes, ifUnmodifiedSince: variant.updatedAt },
      },
      "Variant saved",
      onClose,
    );
  };

  return (
    <DialogShell
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Edit ${variant.name}`}
      description={
        <>
          <span className="font-mono">{variant.sku}</span> · the selling price changes under
          “Prices”, so every change keeps its history.
        </>
      }
      error={error}
      submitLabel="Save variant"
      pending={mutation.isPending}
      onSubmit={submit}
    >
      <Field id="edit-variant-name" label="Name" required>
        <Input
          id="edit-variant-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={120}
          autoComplete="off"
        />
      </Field>
      <Field
        id="edit-variant-mrp"
        label="MRP"
        hint="Cannot go below a selling price in force or scheduled."
        error={mrpError ?? undefined}
      >
        <MoneyInput
          id="edit-variant-mrp"
          value={mrp}
          onChange={setMrp}
          onInputError={setMrpError}
        />
      </Field>
      {tobacco || variant.contentCount != null ? (
        <Field
          id="edit-variant-count"
          label="Pieces per pack"
          hint={
            tobacco
              ? "Tobacco is sold only in packs of at least 2 (no single sticks, CAT-21). Until this is set the SKU cannot be sold."
              : "How many pieces one sold unit holds."
          }
          error={countError ?? undefined}
        >
          <Input
            id="edit-variant-count"
            value={contentCount}
            onChange={(event) => setContentCount(event.target.value.replace(/\D/g, "").slice(0, 5))}
            inputMode="numeric"
            autoComplete="off"
            className="w-32 tabular-nums"
          />
        </Field>
      ) : null}
      <Field
        id="edit-variant-scale"
        label="Scale code"
        hint="Five digits the shop's weighing scales print on labels for this item (CAT-06). Leave empty if it is not weighed at a scale."
        error={scaleError ?? undefined}
      >
        <Input
          id="edit-variant-scale"
          value={scaleCode}
          onChange={(event) => setScaleCode(event.target.value.replace(/\D/g, "").slice(0, 5))}
          inputMode="numeric"
          autoComplete="off"
          className="w-32 font-mono"
        />
      </Field>
      <Field
        id="edit-variant-attributes"
        label="Attributes"
        hint="One per line, e.g. Size: 1 kg"
        error={attributesError ?? undefined}
      >
        <Textarea
          id="edit-variant-attributes"
          value={attributes}
          onChange={(event) => setAttributes(event.target.value)}
          rows={3}
        />
      </Field>
    </DialogShell>
  );
}

// Barcodes --------------------------------------------------------------------------------------
function AddBarcodeDialog({
  product,
  variant,
  onClose,
  unitCode,
}: {
  product: ProductDto;
  variant: VariantDto;
  onClose: () => void;
  unitCode: string;
}) {
  const mutation = useProductMutation(product.id);
  const { error, run } = useRun(mutation);
  const [id] = useState(() => uuidv7());
  const [generate, setGenerate] = useState(false);
  const [code, setCode] = useState("");
  const [packId, setPackId] = useState("");
  const [primary, setPrimary] = useState(
    variant.barcodes.filter((item) => item.isActive).length === 0,
  );
  const [codeError, setCodeError] = useState<string | null>(null);
  const packs = variant.packs.filter((pack) => pack.isActive);
  const pack = packs.find((item) => item.id === packId) ?? null;

  const submit = () => {
    if (!generate) {
      const check = barcodeCodeSchema.safeParse(code);
      if (!check.success) {
        setCodeError(check.error.issues[0]?.message ?? "Check the barcode");
        return;
      }
    }
    setCodeError(null);
    run(
      {
        method: "post",
        path: `/variants/${variant.id}/barcodes`,
        body: {
          id,
          ...(generate ? { generate: true } : { code: code.trim() }),
          packQtyMilli: pack ? pack.factorMilli : MILLI,
          packId: pack ? pack.id : null,
          isPrimary: primary,
        },
      },
      "Barcode added",
      onClose,
    );
  };

  return (
    <DialogShell
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Add a barcode to ${variant.name}`}
      description="A scan of the barcode sells one unit, or a whole pack when it is a pack barcode."
      error={error}
      submitLabel="Add barcode"
      pending={mutation.isPending}
      onSubmit={submit}
    >
      <SwitchRow
        id="barcode-generate"
        label="Make an in-house barcode"
        description="An EAN-13 starting with 04 that you print yourself."
        checked={generate}
        onCheckedChange={setGenerate}
      />
      {generate ? null : (
        <Field
          id="barcode-code"
          label="Barcode"
          required
          hint="Scan it or type it."
          error={codeError ?? undefined}
        >
          <Input
            id="barcode-code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            className="font-mono"
          />
        </Field>
      )}
      <Field id="barcode-pack" label="One scan sells">
        <SelectControl
          id="barcode-pack"
          value={packId}
          onChange={setPackId}
          placeholder={`1 ${unitCode}`}
          noneLabel={`1 ${unitCode}`}
          options={packs.map((item) => ({
            value: item.id,
            label: `1 ${item.unit.name.toLowerCase()} (${formatQty(milliQty(item.factorMilli))} ${unitCode})`,
          }))}
        />
      </Field>
      <SwitchRow
        id="barcode-primary"
        label="Primary barcode"
        description="Printed on shelf labels and shown on receipts."
        checked={primary}
        onCheckedChange={setPrimary}
      />
    </DialogShell>
  );
}

// Packs -----------------------------------------------------------------------------------------
function AddPackDialog({
  product,
  variant,
  onClose,
}: {
  product: ProductDto;
  variant: VariantDto;
  onClose: () => void;
}) {
  const units = useAllUnits("active");
  const mutation = useProductMutation(product.id);
  const { error, run } = useRun(mutation);
  const [id] = useState(() => uuidv7());
  const [unitId, setUnitId] = useState("");
  const [factor, setFactor] = useState<MilliQty | null>(null);
  const [barcode, setBarcode] = useState("");
  const [purchaseDefault, setPurchaseDefault] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const base = product.baseUnit;

  const submit = () => {
    const problems: Record<string, string> = {};
    if (!unitId) problems.unit = "Choose what the pack is called";
    if (factor === null || factor < 2)
      problems.factor = `Enter how many ${base.code} one pack holds`;
    else if (product.saleType === "piece" && factor % MILLI !== 0)
      problems.factor = "A pack holds whole pieces";
    if (barcode.trim()) {
      const check = barcodeCodeSchema.safeParse(barcode);
      if (!check.success) problems.barcode = check.error.issues[0]?.message ?? "Check the barcode";
    }
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    run(
      {
        method: "post",
        path: `/variants/${variant.id}/packs`,
        body: {
          id,
          unitId,
          factorMilli: factor,
          isPurchaseDefault: purchaseDefault,
          barcode: barcode.trim() || null,
        },
      },
      "Pack added",
      onClose,
    );
  };

  return (
    <DialogShell
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Add a pack to ${variant.name}`}
      description={`A carton, dozen or bag holding a fixed number of ${base.name.toLowerCase()}. Used to buy and receive in packs.`}
      error={error}
      submitLabel="Add pack"
      pending={mutation.isPending}
      onSubmit={submit}
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field id="pack-unit" label="Called" required error={errors.unit}>
          <WithQuickCreate entity="unit" onCreated={(created) => setUnitId(created.id)}>
            <SelectControl
              id="pack-unit"
              value={unitId}
              onChange={setUnitId}
              placeholder={units.isPending ? "Loading…" : "e.g. Carton"}
              options={(units.data ?? [])
                .filter((unit) => unit.id !== base.id)
                .map((unit) => ({ value: unit.id, label: `${unit.name} (${unit.code})` }))}
              invalid={Boolean(errors.unit)}
            />
          </WithQuickCreate>
        </Field>
        <Field id="pack-factor" label="Holds" required error={errors.factor}>
          <QtyInput
            id="pack-factor"
            value={factor}
            onChange={setFactor}
            onInputError={(message) => setErrors((all) => ({ ...all, factor: message ?? "" }))}
            unit={base.code}
            allowsFraction={base.allowsFraction}
          />
        </Field>
      </div>
      <Field
        id="pack-barcode"
        label="Pack barcode"
        hint="Optional; a scan sells the whole pack."
        error={errors.barcode}
      >
        <Input
          id="pack-barcode"
          value={barcode}
          onChange={(event) => setBarcode(event.target.value)}
          inputMode="numeric"
          autoComplete="off"
          className="font-mono"
        />
      </Field>
      <SwitchRow
        id="pack-purchase-default"
        label="Order in this pack by default"
        description="Purchase orders suggest quantities in this pack."
        checked={purchaseDefault}
        onCheckedChange={setPurchaseDefault}
      />
    </DialogShell>
  );
}

// Status ----------------------------------------------------------------------------------------
export function StatusDialog({
  title,
  current,
  path,
  productId,
  onClose,
}: {
  title: string;
  current: ProductStatus;
  path: string;
  productId: string;
  onClose: () => void;
}) {
  const mutation = useProductMutation(productId);
  const { error, run } = useRun(mutation);
  const [status, setStatus] = useState<string>(current === "active" ? "discontinued" : "active");
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  return (
    <DialogShell
      open
      onOpenChange={(open) => !open && onClose()}
      title={title}
      description="Discontinued items still sell what is left but are no longer reordered. Blocked items cannot be sold (recalls, quality holds)."
      error={error}
      submitLabel="Change status"
      pending={mutation.isPending}
      destructive={status === "blocked"}
      onSubmit={() => {
        if (!reason.trim()) {
          setReasonError("Give a reason");
          return;
        }
        run(
          { method: "post", path, body: { status, reason: reason.trim() } },
          "Status changed",
          onClose,
        );
      }}
    >
      <Field id="status-value" label="New status" required>
        <SelectControl
          id="status-value"
          value={status}
          onChange={setStatus}
          placeholder="Choose"
          options={PRODUCT_STATUSES.filter((value) => value !== current).map((value) => ({
            value,
            label: PRODUCT_STATUS_LABELS[value],
          }))}
        />
      </Field>
      <Field id="status-reason" label="Reason" required error={reasonError ?? undefined}>
        <Textarea
          id="status-reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={500}
          aria-invalid={reasonError ? true : undefined}
        />
      </Field>
    </DialogShell>
  );
}

// The tab ---------------------------------------------------------------------------------------
type Open =
  | { kind: "edit" | "barcode" | "pack" | "status" | "scale-label"; variant: VariantDto }
  | { kind: "remove-barcode"; variant: VariantDto; barcode: BarcodeDto }
  | null;

function BarcodeRow({
  barcode,
  unitCode,
  canEdit,
  onRemove,
}: {
  barcode: BarcodeDto;
  unitCode: string;
  canEdit: boolean;
  onRemove: () => void;
}) {
  return (
    <li className="flex items-center gap-2 py-1.5">
      <Barcode className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="font-mono text-sm">{barcode.code}</span>
      <span className="text-xs text-muted-foreground">
        {barcode.packQtyMilli === MILLI
          ? `1 ${unitCode}`
          : `${formatQty(milliQty(barcode.packQtyMilli))} ${unitCode}`}
        {barcode.kind === "inhouse" ? " · in-house" : ""}
      </span>
      {barcode.isPrimary ? <Badge tone="primary">Primary</Badge> : null}
      {canEdit ? (
        <Button
          variant="ghost"
          size="icon-sm"
          className="ml-auto"
          aria-label={`Remove barcode ${barcode.code}`}
          onClick={onRemove}
        >
          <Trash2 aria-hidden />
        </Button>
      ) : null}
    </li>
  );
}

/** CAT-02, CAT-03, CAT-05: every variant with its price, MRP, barcodes and pack units. */
export function VariantsTab({ product, canEdit }: { product: ProductDto; canEdit: boolean }) {
  const mutation = useProductMutation(product.id);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<Open>(null);
  const { can } = useSession();
  const canScale = can("label_scale.manage");
  const unitCode = product.baseUnit.code;
  const variants = [...product.variants].sort(
    (left, right) =>
      Number(right.isDefault) - Number(left.isDefault) || left.sortOrder - right.sortOrder,
  );
  const quick = (request: Parameters<Mutation["mutate"]>[0], success: string) =>
    mutation.mutate(request, {
      onSuccess: () => toast.success(success),
      onError: (error) => toast.error(errorMessage(error)),
    });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {variants.length} variant{variants.length === 1 ? "" : "s"} ·{" "}
          {product.vatExempt
            ? "VAT exempt."
            : `VAT ${formatPercent(product.vatRateBp)} included in every price.`}
        </p>
        {canEdit ? (
          <Button variant="outline" onClick={() => setAdding(true)}>
            <Plus aria-hidden />
            Add variant
          </Button>
        ) : null}
      </div>
      <ul className="flex flex-col gap-3" aria-label="Variants">
        {variants.map((variant) => {
          const barcodes = variant.barcodes.filter((item) => item.isActive);
          const packs = variant.packs;
          return (
            <li key={variant.id} className="rounded-lg border bg-card">
              <div className="flex flex-wrap items-start gap-3 p-4">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{variant.name}</span>
                    {variant.isDefault ? (
                      <Badge tone="primary">
                        <Star aria-hidden />
                        Default
                      </Badge>
                    ) : null}
                    {variant.status === "active" ? null : (
                      <ProductStatusBadge status={variant.status} />
                    )}
                  </span>
                  <span className="font-mono text-sm text-muted-foreground">
                    {variant.sku}
                    {variant.scaleCode ? ` · scale ${variant.scaleCode}` : ""}
                  </span>
                  {Object.keys(variant.attributes).length > 0 ? (
                    <span className="text-xs text-muted-foreground">
                      {Object.entries(variant.attributes)
                        .map(([key, value]) => `${key}: ${value}`)
                        .join(" · ")}
                    </span>
                  ) : null}
                </div>
                <dl className="order-last flex basis-full gap-6 sm:order-none sm:basis-auto sm:text-right">
                  <div className="flex flex-col">
                    <dt className="text-xs text-muted-foreground">Price</dt>
                    <dd className="text-lg font-semibold">
                      <Money value={paisa(variant.pricePaisa)} />
                    </dd>
                  </div>
                  <div className="flex flex-col">
                    <dt className="text-xs text-muted-foreground">MRP</dt>
                    <dd className="text-lg">
                      {variant.mrpPaisa === null ? (
                        <span className="text-muted-foreground">None</span>
                      ) : (
                        <Money value={paisa(variant.mrpPaisa)} />
                      )}
                    </dd>
                  </div>
                  {variant.cost ? (
                    <div className="flex flex-col">
                      <dt className="text-xs text-muted-foreground">Avg. cost</dt>
                      <dd className="text-lg">
                        <Money value={paisa(variant.cost.avgCostPaisa)} />
                      </dd>
                    </div>
                  ) : null}
                </dl>
                {canEdit || (canScale && variant.scaleCode) ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Actions for ${variant.name}`}
                      >
                        <MoreHorizontal aria-hidden />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {canEdit ? (
                        <DropdownMenuItem onSelect={() => setOpen({ kind: "edit", variant })}>
                          <Pencil aria-hidden />
                          Edit name, MRP, attributes
                        </DropdownMenuItem>
                      ) : null}
                      {!canEdit || variant.isDefault ? null : (
                        <DropdownMenuItem
                          onSelect={() =>
                            quick(
                              {
                                method: "patch",
                                path: `/variants/${variant.id}`,
                                body: { isDefault: true, ifUnmodifiedSince: variant.updatedAt },
                              },
                              "Default variant changed",
                            )
                          }
                        >
                          <Star aria-hidden />
                          Make default
                        </DropdownMenuItem>
                      )}
                      {canEdit ? (
                        <DropdownMenuItem onSelect={() => setOpen({ kind: "status", variant })}>
                          <Tags aria-hidden />
                          Change status
                        </DropdownMenuItem>
                      ) : null}
                      {canScale && variant.scaleCode ? (
                        <DropdownMenuItem
                          onSelect={() => setOpen({ kind: "scale-label", variant })}
                        >
                          <Scale aria-hidden />
                          Scale label
                        </DropdownMenuItem>
                      ) : null}
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : null}
              </div>
              <div className="grid grid-cols-1 gap-4 border-t p-4 md:grid-cols-2">
                <section className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">Barcodes</h3>
                    {canEdit ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setOpen({ kind: "barcode", variant })}
                        aria-label={`Add a barcode to ${variant.name}`}
                      >
                        <Plus aria-hidden />
                        Add
                      </Button>
                    ) : null}
                  </div>
                  {barcodes.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No barcode — it can only be found by name or SKU.
                    </p>
                  ) : (
                    <ul className="flex flex-col">
                      {barcodes.map((barcode) => (
                        <BarcodeRow
                          key={barcode.id}
                          barcode={barcode}
                          unitCode={unitCode}
                          canEdit={canEdit}
                          onRemove={() => setOpen({ kind: "remove-barcode", variant, barcode })}
                        />
                      ))}
                    </ul>
                  )}
                </section>
                <section className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">Packs</h3>
                    {canEdit ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setOpen({ kind: "pack", variant })}
                        aria-label={`Add a pack to ${variant.name}`}
                      >
                        <Plus aria-hidden />
                        Add
                      </Button>
                    ) : null}
                  </div>
                  {packs.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Sold and bought by the single {product.baseUnit.name.toLowerCase()}.
                    </p>
                  ) : (
                    <ul className="flex flex-col">
                      {packs.map((pack) => (
                        <li key={pack.id} className="flex flex-wrap items-center gap-2 py-1.5">
                          <Boxes className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                          <span className="text-sm">
                            {pack.unit.name} of {formatQty(milliQty(pack.factorMilli))} {unitCode}
                          </span>
                          {pack.isPurchaseDefault ? <Badge tone="info">Order default</Badge> : null}
                          {pack.isActive ? null : <Badge>Inactive</Badge>}
                          {canEdit ? (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  className="ml-auto"
                                  aria-label={`Actions for ${pack.unit.name} pack`}
                                >
                                  <MoreHorizontal aria-hidden />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                {pack.isActive && !pack.isPurchaseDefault ? (
                                  <DropdownMenuItem
                                    onSelect={() =>
                                      quick(
                                        {
                                          method: "patch",
                                          path: `/variants/${variant.id}/packs/${pack.id}`,
                                          body: { isPurchaseDefault: true },
                                        },
                                        "Ordering pack changed",
                                      )
                                    }
                                  >
                                    <Star aria-hidden />
                                    Order in this pack
                                  </DropdownMenuItem>
                                ) : null}
                                <DropdownMenuItem
                                  destructive={pack.isActive}
                                  onSelect={() =>
                                    quick(
                                      {
                                        method: "post",
                                        path: `/variants/${variant.id}/packs/${pack.id}/${pack.isActive ? "deactivate" : "activate"}`,
                                      },
                                      pack.isActive ? "Pack deactivated" : "Pack reactivated",
                                    )
                                  }
                                >
                                  {pack.isActive ? "Deactivate" : "Reactivate"}
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </li>
          );
        })}
      </ul>

      <AddVariantDialog product={product} open={adding} onOpenChange={setAdding} />
      {open?.kind === "edit" ? (
        <EditVariantDialog
          key={open.variant.updatedAt}
          product={product}
          variant={open.variant}
          onClose={() => setOpen(null)}
        />
      ) : null}
      {open?.kind === "barcode" ? (
        <AddBarcodeDialog
          product={product}
          variant={open.variant}
          unitCode={unitCode}
          onClose={() => setOpen(null)}
        />
      ) : null}
      {open?.kind === "pack" ? (
        <AddPackDialog product={product} variant={open.variant} onClose={() => setOpen(null)} />
      ) : null}
      {open?.kind === "scale-label" ? (
        <PluDetailsDialog variant={open.variant} onClose={() => setOpen(null)} />
      ) : null}
      {open?.kind === "status" ? (
        <StatusDialog
          title={`Change the status of ${open.variant.name}`}
          current={open.variant.status}
          path={`/variants/${open.variant.id}/status`}
          productId={product.id}
          onClose={() => setOpen(null)}
        />
      ) : null}
      <ConfirmDialog
        open={open?.kind === "remove-barcode"}
        onOpenChange={(next) => !next && setOpen(null)}
        title={open?.kind === "remove-barcode" ? `Remove barcode ${open.barcode.code}?` : ""}
        description="Scanning it will no longer find this product. Sales already made keep it."
        confirmLabel="Remove barcode"
        destructive
        pending={mutation.isPending}
        onConfirm={() => {
          if (open?.kind !== "remove-barcode") return;
          mutation.mutate(
            { method: "delete", path: `/variants/${open.variant.id}/barcodes/${open.barcode.id}` },
            {
              onSuccess: () => {
                toast.success("Barcode removed");
                setOpen(null);
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          );
        }}
      />
    </div>
  );
}
