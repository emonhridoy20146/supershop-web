"use client";

import {
  businessDateOf,
  formatBDT,
  uuidv7,
  MAX_PRODUCT_IMAGES,
  milliQty,
  paisa,
  type MilliQty,
  type Paisa,
  type PriceChangeDto,
  type PriceChangeStatus,
  type ProductDto,
  type VariantDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  FileText,
  ImageIcon,
  Store,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Field, FormError } from "@/components/form/field";
import { ImageUploadButton } from "@/components/image-upload";
import { Money, Qty } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState } from "@/components/states";
import { StatusBadge, type Status } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/misc";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { errorMessage, isStale, useAllBranches } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { api, ApiError } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useProductMutation, useVariantBranch } from "./api";
import { useAllPriceGroups } from "./price-groups";

/** Q-VAT13 (D-159): a price under the Mushak-4.3 declaration in force was refused. */
function isBelowDeclared(error: unknown): boolean {
  return error instanceof ApiError && error.rule === "PRICE_BELOW_DECLARED";
}

/** The way out of a refused price: file a new Mushak-4.3 declaration first. */
function BelowDeclaredLink() {
  return (
    <Button asChild variant="outline" size="sm" className="self-start">
      <Link href="/vat/coefficients/new">
        <FileText aria-hidden />
        Start a new Mushak-4.3 declaration
      </Link>
    </Button>
  );
}

function Loading() {
  return (
    <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-12 w-full" />
    </div>
  );
}

function variantChoices(product: ProductDto) {
  return product.variants.map((variant) => ({
    value: variant.id,
    label: `${variant.name} · ${variant.sku}`,
  }));
}

// Images (CAT-07) -------------------------------------------------------------------------------
export function ImagesTab({ product, canEdit }: { product: ProductDto; canEdit: boolean }) {
  const mutation = useProductMutation(product.id);
  const [removing, setRemoving] = useState<string | null>(null);
  const images = [...product.images].sort((left, right) => left.sortOrder - right.sortOrder);
  const full = images.length >= MAX_PRODUCT_IMAGES;

  const move = (index: number, by: -1 | 1) => {
    const order = images.map((image) => image.id);
    const [moved] = order.splice(index, 1);
    if (!moved) return;
    order.splice(index + by, 0, moved);
    mutation.mutate(
      { method: "put", path: `/products/${product.id}/images/order`, body: { imageIds: order } },
      { onError: (error) => toast.error(errorMessage(error)) },
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          The first picture is the main one on the POS and the storefront. Up to{" "}
          {MAX_PRODUCT_IMAGES}; square JPEG, PNG or WebP up to 5 MB.
        </p>
        {canEdit ? (
          <ImageUploadButton
            purpose="catalog_image"
            disabled={full}
            onUploaded={(file) =>
              mutation
                .mutateAsync({
                  method: "post",
                  path: `/products/${product.id}/images`,
                  body: { fileId: file.id },
                })
                .then(() => {
                  toast.success("Picture added");
                })
            }
          >
            {full ? "Picture limit reached" : "Add picture"}
          </ImageUploadButton>
        ) : null}
      </div>
      {images.length === 0 ? (
        <div className="rounded-lg border">
          <EmptyState
            icon={ImageIcon}
            title="No pictures yet"
            description="Products with a picture are found faster on the POS and sell better online."
          />
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label="Pictures">
          {images.map((image, index) => (
            <li key={image.id} className="flex flex-col gap-2 rounded-lg border bg-card p-2">
              <div className="relative aspect-square overflow-hidden rounded-md bg-muted/40">
                <Image
                  src={image.url}
                  alt={`${product.name}, picture ${index + 1}`}
                  fill
                  unoptimized
                  sizes="(min-width: 1024px) 25vw, 50vw"
                  className="object-contain"
                />
              </div>
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs text-muted-foreground">
                  {index === 0 ? "Main picture" : `Picture ${index + 1}`}
                </span>
                {canEdit ? (
                  <span className="flex">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Move earlier"
                      disabled={index === 0 || mutation.isPending}
                      onClick={() => move(index, -1)}
                    >
                      <ArrowUp aria-hidden />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Move later"
                      disabled={index === images.length - 1 || mutation.isPending}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDown aria-hidden />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove picture ${index + 1}`}
                      onClick={() => setRemoving(image.id)}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </span>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title="Remove this picture?"
        confirmLabel="Remove picture"
        destructive
        pending={mutation.isPending}
        onConfirm={() => {
          if (!removing) return;
          mutation.mutate(
            { method: "delete", path: `/products/${product.id}/images/${removing}` },
            {
              onSuccess: () => {
                toast.success("Picture removed");
                setRemoving(null);
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          );
        }}
      />
    </div>
  );
}

// Branch settings (CAT-08) ----------------------------------------------------------------------
function BranchSettingsForm({
  product,
  variant,
  branchId,
  canEdit,
  canPrice,
}: {
  product: ProductDto;
  variant: VariantDto;
  branchId: string;
  canEdit: boolean;
  canPrice: boolean;
}) {
  const settings = useVariantBranch(variant.id, branchId);
  if (settings.isError)
    return <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />;
  if (settings.isPending) return <Loading />;
  return (
    <BranchSettingsFields
      key={`${variant.id}-${branchId}-${settings.data.updatedAt ?? "new"}`}
      product={product}
      variant={variant}
      branchId={branchId}
      data={settings.data}
      canEdit={canEdit}
      canPrice={canPrice}
    />
  );
}

function BranchSettingsFields({
  product,
  variant,
  branchId,
  data,
  canEdit,
  canPrice,
}: {
  product: ProductDto;
  variant: VariantDto;
  branchId: string;
  data: NonNullable<ReturnType<typeof useVariantBranch>["data"]>;
  canEdit: boolean;
  canPrice: boolean;
}) {
  const mutation = useProductMutation(product.id);
  const unit = product.baseUnit;
  const toQty = (value: number | null) => (value === null ? null : milliQty(value));
  const [listed, setListed] = useState(data.isListed);
  const [min, setMin] = useState<MilliQty | null>(toQty(data.minQtyMilli));
  const [max, setMax] = useState<MilliQty | null>(toQty(data.maxQtyMilli));
  const [reorder, setReorder] = useState<MilliQty | null>(toQty(data.reorderQtyMilli));
  const [legalMax, setLegalMax] = useState<MilliQty | null>(toQty(data.legalMaxQtyMilli ?? null));
  const [override, setOverride] = useState<Paisa | null>(
    data.overridePricePaisa === null ? null : paisa(data.overridePricePaisa),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [belowDeclared, setBelowDeclared] = useState(false);
  const [saving, setSaving] = useState(false);
  // One id per edit, so a retried save cannot change the price twice (04 §7).
  const [priceChangeId] = useState(() => uuidv7());

  const settingsChanged =
    listed !== data.isListed ||
    min !== data.minQtyMilli ||
    max !== data.maxQtyMilli ||
    reorder !== data.reorderQtyMilli ||
    legalMax !== (data.legalMaxQtyMilli ?? null);
  const priceChanged = override !== data.overridePricePaisa;

  const save = async () => {
    setFormError(null);
    const problems: Record<string, string> = { ...errors };
    if (min !== null && max !== null && max < min)
      problems.max = "The maximum cannot be below the minimum";
    if (legalMax !== null && max !== null && max > legalMax)
      problems.max = "The maximum cannot be above the legal holding limit";
    if (override !== null && variant.mrpPaisa !== null && override > variant.mrpPaisa)
      problems.override = "The branch price cannot be above the MRP";
    if (Object.values(problems).some(Boolean)) {
      setErrors(problems);
      return;
    }
    setSaving(true);
    try {
      if (settingsChanged)
        await mutation.mutateAsync({
          method: "put",
          path: `/variants/${variant.id}/branches/${branchId}`,
          body: {
            isListed: listed,
            minQtyMilli: min,
            maxQtyMilli: max,
            reorderQtyMilli: reorder,
            legalMaxQtyMilli: legalMax,
            ...(data.updatedAt ? { ifUnmodifiedSince: data.updatedAt } : {}),
          },
        });
      if (priceChanged) {
        await mutation.mutateAsync({
          method: "post",
          path: "/price-changes",
          body: {
            id: priceChangeId,
            variantId: variant.id,
            branchId,
            newPricePaisa: override,
            reason: override === null ? "Branch price removed" : "Branch price set",
          },
        });
      }
      toast.success("Branch settings saved");
    } catch (error) {
      setBelowDeclared(isBelowDeclared(error));
      setFormError(
        isStale(error)
          ? "Someone else changed these settings. Choose the branch again to reload them."
          : errorMessage(error),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <FormError message={formError} />
      {belowDeclared ? <BelowDeclaredLink /> : null}
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <div className="flex flex-col gap-1 rounded-lg border bg-card p-4">
          <dt className="text-sm text-muted-foreground">Price here</dt>
          <dd className="text-xl font-semibold">
            <Money value={paisa(data.effectivePricePaisa)} />
          </dd>
        </div>
        <div className="flex flex-col gap-1 rounded-lg border bg-card p-4">
          <dt className="text-sm text-muted-foreground">On hand</dt>
          <dd className="text-xl font-semibold">
            <Qty value={milliQty(data.onHandMilli)} unit={unit.code} />
          </dd>
        </div>
      </dl>
      <SwitchRow
        id="branch-listed"
        label="Sold in this branch"
        description="Off hides it from this branch’s POS and online shop; stock stays."
        checked={listed}
        onCheckedChange={setListed}
        disabled={!canEdit}
      />
      {legalMax !== null && data.onHandMilli > legalMax ? (
        <Alert tone="warning" title="Above the legal holding limit">
          This branch holds <Qty value={milliQty(data.onHandMilli)} unit={unit.code} />, more than
          the <Qty value={legalMax} unit={unit.code} /> it may hold. Receipts are refused until it
          is under the limit.
        </Alert>
      ) : null}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {(
          [
            ["min", "Minimum stock", "Below this it shows as low stock.", min, setMin],
            ["max", "Maximum stock", "Reorder suggestions fill up to this.", max, setMax],
            [
              "reorder",
              "Reorder quantity",
              "A fixed amount to order instead.",
              reorder,
              setReorder,
            ],
            [
              "legalMax",
              "Legal maximum holding",
              "The most this branch may hold by law; receipts above it are refused.",
              legalMax,
              setLegalMax,
            ],
          ] as const
        ).map(([key, label, hint, value, set]) => (
          <Field key={key} id={`branch-${key}`} label={label} hint={hint} error={errors[key]}>
            <QtyInput
              id={`branch-${key}`}
              value={value}
              onChange={(next) => {
                set(next);
                setErrors((all) => ({ ...all, [key]: "" }));
              }}
              onInputError={(message) => setErrors((all) => ({ ...all, [key]: message ?? "" }))}
              unit={unit.code}
              allowsFraction={unit.allowsFraction}
              disabled={!canEdit}
            />
          </Field>
        ))}
      </div>
      <Field
        id="branch-override"
        label="Branch price"
        hint={
          canPrice
            ? `Leave empty to sell at the ${
                data.groupPricePaisa !== null
                  ? `price group's price (${formatBDT(paisa(data.groupPricePaisa))})`
                  : `base price (${formatBDT(paisa(variant.pricePaisa))})`
              }. Takes effect at once and is kept in the price history.`
            : "Changing prices needs the price permission."
        }
        error={errors.override}
      >
        <MoneyInput
          id="branch-override"
          value={override}
          onChange={(next) => {
            setOverride(next);
            setErrors((all) => ({ ...all, override: "" }));
          }}
          onInputError={(message) => setErrors((all) => ({ ...all, override: message ?? "" }))}
          disabled={!canPrice}
          placeholder="Base price"
        />
      </Field>
      {canEdit || canPrice ? (
        <div className="flex justify-end">
          <Button
            onClick={() => void save()}
            disabled={saving || (!settingsChanged && !priceChanged)}
            aria-busy={saving}
          >
            {saving ? "Saving…" : "Save branch settings"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function BranchesTab({ product, canEdit }: { product: ProductDto; canEdit: boolean }) {
  const { can, activeBranch } = useSession();
  const branches = useAllBranches("active");
  const [variantId, setVariantId] = useState(
    product.variants.find((variant) => variant.isDefault)?.id ?? product.variants[0]?.id ?? "",
  );
  const [branchId, setBranchId] = useState(activeBranch?.id ?? "");
  const variant = product.variants.find((item) => item.id === variantId);

  return (
    <div className="flex max-w-240 flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Each branch can stop selling an item, keep its own stock levels and charge its own price.
      </p>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field id="branch-variant" label="Variant">
          <SelectControl
            id="branch-variant"
            value={variantId}
            onChange={setVariantId}
            placeholder="Choose a variant"
            options={variantChoices(product)}
          />
        </Field>
        <Field id="branch-branch" label="Branch">
          <SelectControl
            id="branch-branch"
            value={branchId}
            onChange={setBranchId}
            placeholder={branches.isPending ? "Loading…" : "Choose a branch"}
            options={(branches.data ?? []).map((branch) => ({
              value: branch.id,
              label: `${branch.code} · ${branch.name}`,
            }))}
          />
        </Field>
      </div>
      {!variant || !branchId ? (
        <div className="rounded-lg border">
          <EmptyState icon={Store} title="Choose a variant and a branch" />
        </div>
      ) : (
        <BranchSettingsForm
          product={product}
          variant={variant}
          branchId={branchId}
          canEdit={canEdit}
          canPrice={can("product.price.update")}
        />
      )}
    </div>
  );
}

// Prices (PRC-01, PRC-02) -----------------------------------------------------------------------
const PRICE_STATUS: Readonly<Record<PriceChangeStatus, Status>> = {
  scheduled: "pending",
  applied: "posted",
  cancelled: "cancelled",
  failed: "rejected",
};
const PRICE_STATUS_LABEL: Readonly<Record<PriceChangeStatus, string>> = {
  scheduled: "Scheduled",
  applied: "Applied",
  cancelled: "Cancelled",
  failed: "Failed",
};

/** Where a price change applies: one branch, a price group, or the base price. */
function whereOf(change: PriceChangeDto): string {
  if (change.branch) return change.branch.code;
  if (change.priceGroup) return `Group ${change.priceGroup.code}`;
  return "All branches";
}

function ChangePriceDialog({
  product,
  open,
  onOpenChange,
}: {
  product: ProductDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const mutation = useProductMutation(product.id);
  const [variantId, setVariantId] = useState(
    product.variants.find((variant) => variant.isDefault)?.id ?? product.variants[0]?.id ?? "",
  );
  const [price, setPrice] = useState<Paisa | null>(null);
  const [groupId, setGroupId] = useState("");
  const [removeGroupPrice, setRemoveGroupPrice] = useState(false);
  const groups = useAllPriceGroups("active");
  const group = (groups.data ?? []).find((entry) => entry.id === groupId) ?? null;
  const [when, setWhen] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [belowDeclared, setBelowDeclared] = useState(false);
  const [id, setId] = useState(() => uuidv7());
  const variant = product.variants.find((item) => item.id === variantId);

  const close = (next: boolean) => {
    if (!next) {
      setPrice(null);
      setGroupId("");
      setRemoveGroupPrice(false);
      setWhen("");
      setReason("");
      setErrors({});
      setFormError(null);
      setId(uuidv7());
    }
    onOpenChange(next);
  };

  const submit = async () => {
    const problems: Record<string, string> = {};
    const removing = group !== null && removeGroupPrice;
    if (price === null && !removing) problems.price = "Enter the new price";
    else if (price !== null && !removing && variant?.mrpPaisa != null && price > variant.mrpPaisa)
      problems.price = "The price cannot be above the MRP";
    let effectiveAt: string | undefined;
    if (when) {
      const at = new Date(`${when}:00+06:00`);
      if (Number.isNaN(at.getTime()) || at.getTime() <= Date.now())
        problems.when = "Choose a time in the future, or leave it empty for now";
      else effectiveAt = at.toISOString();
    }
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    setFormError(null);
    try {
      await mutation.mutateAsync({
        method: "post",
        path: "/price-changes",
        body: {
          id,
          variantId,
          branchId: null,
          priceGroupId: group?.id ?? null,
          newPricePaisa: removing ? null : price,
          ...(effectiveAt ? { effectiveAt } : {}),
          reason: reason.trim() || null,
        },
      });
      toast.success(
        effectiveAt
          ? "Price change scheduled"
          : removing
            ? `${group?.code ?? ""} price removed`
            : "Price changed",
      );
      close(false);
    } catch (error) {
      setBelowDeclared(isBelowDeclared(error));
      setFormError(errorMessage(error));
    }
  };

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
            <DialogTitle>Change the selling price</DialogTitle>
            <DialogDescription>
              The base price, or the price of a price group (zone). A branch charges its own price,
              else its group&apos;s, else the base price. Every change is kept.
            </DialogDescription>
          </DialogHeader>
          <FormError message={formError} />
          {belowDeclared ? <BelowDeclaredLink /> : null}
          <Field id="price-variant" label="Variant" required>
            <SelectControl
              id="price-variant"
              value={variantId}
              onChange={setVariantId}
              placeholder="Choose"
              options={variantChoices(product)}
            />
          </Field>
          {(groups.data ?? []).length > 0 ? (
            <Field
              id="price-target"
              label="Price for"
              hint={
                group
                  ? `Branches in ${group.name} (${group.branchCount}).`
                  : "Every branch without its own or a group price."
              }
            >
              <SelectControl
                id="price-target"
                value={groupId}
                onChange={(value) => {
                  setGroupId(value);
                  setRemoveGroupPrice(false);
                }}
                placeholder="Base price"
                noneLabel="Base price (all branches)"
                options={(groups.data ?? []).map((entry) => ({
                  value: entry.id,
                  label: `Group ${entry.code} · ${entry.name}`,
                }))}
              />
            </Field>
          ) : null}
          {group ? (
            <div className="flex items-start gap-2">
              <Checkbox
                id="price-remove-group"
                checked={removeGroupPrice}
                onCheckedChange={(value) => {
                  setRemoveGroupPrice(value === true);
                  setErrors((all) => ({ ...all, price: "" }));
                }}
              />
              <Label htmlFor="price-remove-group" className="text-sm font-normal leading-snug">
                Remove the {group.code} price: its branches go back to the base price.
              </Label>
            </div>
          ) : null}
          {variant ? (
            <p className="text-sm text-muted-foreground">
              Now <Money value={paisa(variant.pricePaisa)} className="text-foreground" />
              {variant.mrpPaisa !== null ? (
                <>
                  {" "}
                  · MRP <Money value={paisa(variant.mrpPaisa)} className="text-foreground" />
                </>
              ) : null}
            </p>
          ) : null}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field
              id="price-new"
              label="New price"
              required
              hint="VAT included."
              error={errors.price}
            >
              <MoneyInput
                id="price-new"
                disabled={group !== null && removeGroupPrice}
                value={price}
                onChange={setPrice}
                onInputError={(message) => setErrors((all) => ({ ...all, price: message ?? "" }))}
                autoFocus
              />
            </Field>
            <Field
              id="price-when"
              label="Takes effect"
              hint="Empty = now. Dhaka time."
              error={errors.when}
            >
              <Input
                id="price-when"
                type="datetime-local"
                value={when}
                min={`${businessDateOf(new Date())}T00:00`}
                onChange={(event) => setWhen(event.target.value)}
              />
            </Field>
          </div>
          <Field id="price-reason" label="Reason" hint="e.g. Supplier price rise, Eid offer.">
            <Input
              id="price-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={300}
              autoComplete="off"
            />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => close(false)} disabled={mutation.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
              {mutation.isPending ? "Saving…" : when ? "Schedule change" : "Change price"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PricesTab({ product }: { product: ProductDto }) {
  const { can } = useSession();
  const canPrice = can("product.price.update");
  const mutation = useProductMutation(product.id);
  const [changing, setChanging] = useState(false);
  const [cancelling, setCancelling] = useState<PriceChangeDto | null>(null);
  const history = useQuery({
    queryKey: ["products", "detail", product.id, "price-changes"],
    queryFn: () =>
      api.list<PriceChangeDto>("/price-changes", {
        query: { productId: product.id, pageSize: 100, sort: "-effectiveAt" },
      }),
  });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Every price this product has had, including branch prices and scheduled changes.
        </p>
        {canPrice ? (
          <Button variant="outline" onClick={() => setChanging(true)}>
            <CalendarClock aria-hidden />
            Change price
          </Button>
        ) : null}
      </div>
      {history.isError ? (
        <div className="rounded-lg border">
          <ErrorState error={history.error} onRetry={() => void history.refetch()} />
        </div>
      ) : history.isPending ? (
        <Loading />
      ) : history.data.data.length === 0 ? (
        <div className="rounded-lg border">
          <EmptyState
            icon={CalendarClock}
            title="No price changes yet"
            description="The price set when the product was added is still in force."
          />
        </div>
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-lg border md:block">
            <Table>
              <caption className="sr-only">Price history</caption>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>When</TableHead>
                  <TableHead>Variant</TableHead>
                  <TableHead>Where</TableHead>
                  <TableHead className="text-right">From</TableHead>
                  <TableHead className="text-right">To</TableHead>
                  <TableHead>Status</TableHead>
                  {canPrice ? <TableHead className="sr-only">Actions</TableHead> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {history.data.data.map((change) => (
                  <TableRow key={change.id}>
                    <TableCell className="whitespace-nowrap tabular-nums">
                      {formatDateTime(change.effectiveAt)}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col">
                        <span>{change.variant.name}</span>
                        <span className="text-xs text-muted-foreground">
                          {change.reason ?? change.failureReason ?? ""}
                          {change.createdBy ? ` · ${change.createdBy.name}` : ""}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>{whereOf(change)}</TableCell>
                    <TableCell className="text-right">
                      {change.oldPricePaisa === null ? (
                        "Base"
                      ) : (
                        <Money value={paisa(change.oldPricePaisa)} />
                      )}
                    </TableCell>
                    <TableCell className="text-right font-medium">
                      {change.newPricePaisa === null ? (
                        "Base"
                      ) : (
                        <Money value={paisa(change.newPricePaisa)} />
                      )}
                    </TableCell>
                    <TableCell>
                      <StatusBadge
                        status={PRICE_STATUS[change.status]}
                        label={PRICE_STATUS_LABEL[change.status]}
                      />
                    </TableCell>
                    {canPrice ? (
                      <TableCell className="text-right">
                        {change.status === "scheduled" ? (
                          <Button variant="ghost" size="sm" onClick={() => setCancelling(change)}>
                            <X aria-hidden />
                            Cancel
                          </Button>
                        ) : null}
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <ul className="flex flex-col gap-2 md:hidden" aria-label="Price history">
            {history.data.data.map((change) => (
              <li key={change.id} className="flex flex-col gap-1 rounded-lg border bg-card p-4">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium">{change.variant.name}</span>
                  {change.newPricePaisa === null ? (
                    <span>Base price</span>
                  ) : (
                    <Money value={paisa(change.newPricePaisa)} className="font-medium" />
                  )}
                </div>
                <span className="text-sm text-muted-foreground">
                  {formatDateTime(change.effectiveAt)} · {whereOf(change)}
                </span>
                <div className="flex items-center justify-between gap-2">
                  <StatusBadge
                    status={PRICE_STATUS[change.status]}
                    label={PRICE_STATUS_LABEL[change.status]}
                  />
                  {canPrice && change.status === "scheduled" ? (
                    <Button variant="ghost" size="sm" onClick={() => setCancelling(change)}>
                      Cancel
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {canPrice ? (
        <Alert tone="info" title="Branch prices are set under Branches">
          A branch price overrides the base price in that branch only.
        </Alert>
      ) : null}
      <ChangePriceDialog product={product} open={changing} onOpenChange={setChanging} />
      <ConfirmDialog
        open={cancelling !== null}
        onOpenChange={(open) => !open && setCancelling(null)}
        title="Cancel this scheduled price change?"
        description="The current price stays. The cancelled change remains in the history."
        confirmLabel="Cancel price change"
        destructive
        pending={mutation.isPending}
        onConfirm={() => {
          if (!cancelling) return;
          mutation.mutate(
            { method: "post", path: `/price-changes/${cancelling.id}/cancel` },
            {
              onSuccess: () => {
                toast.success("Price change cancelled");
                setCancelling(null);
                void history.refetch();
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          );
        }}
      />
    </div>
  );
}
