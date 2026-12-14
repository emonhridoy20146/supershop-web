"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  barcodeCodeSchema,
  countryCodeSchema,
  DRUG_CLASS_LABELS,
  DRUG_CLASSES,
  type DrugClass,
  type DrugInfo,
  hsCodeSchema,
  paisa,
  parsePercentBp,
  SALE_TYPE_LABELS,
  SALE_TYPES,
  skuSchema,
  slugSchema,
  MAX_SEARCH_ALIASES,
  RESTRICTED_CLASS_LABELS,
  RESTRICTED_CLASSES,
  searchAliasesSchema,
  STORAGE_CONDITION_LABELS,
  COURIER_HAZARDS,
  STORAGE_CONDITIONS,
  type RestrictedClass,
  textSchema,
  uuidv7,
  type Paisa,
  type ProductDto,
} from "@supershop/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { applyServerErrors, describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { useBusiness } from "@/features/settings/api";
import { isStale } from "@/features/settings/common";
import { ViewOnlyNotice } from "@/features/settings/view-only-notice";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { blankToNull, changedValues, wholeNumber } from "@/features/settings/form-values";
import { useVatApprovalOn } from "@/features/vat-rates/api";
import { ProductVatRequest } from "@/features/vat-rates/product-vat-request";
import { ApiError } from "@/lib/api";
import { formatPercent } from "@/lib/format";
import {
  useAllBrands,
  useAllCategories,
  useAllUnits,
  useCreateProduct,
  useProductMutation,
} from "./api";
import { categoryOptions } from "./category-tree";
import { CourierSection } from "./courier-section";
import { LazyQuickCreateButton } from "@/features/quick-create/lazy-button";

const percentField = z.string().transform((value, ctx) => {
  try {
    return parsePercentBp(value);
  } catch {
    ctx.addIssue({ code: "custom", message: "Enter a rate from 0 to 100, e.g. 15 or 7.5" });
    return z.NEVER;
  }
});

const productShape = {
  name: textSchema(160),
  nameBn: blankToNull(textSchema(160)),
  slug: blankToNull(slugSchema),
  categoryId: z.string().min(1, { error: "Choose a category" }),
  brandId: z.string(),
  description: blankToNull(textSchema(4000)),
  baseUnitId: z.string().min(1, { error: "Choose the unit stock is counted in" }),
  saleType: z.enum(SALE_TYPES),
  vatRate: percentField,
  hsCode: blankToNull(hsCodeSchema),
  trackExpiry: z.boolean(),
  trackSerial: z.boolean(),
  warrantyMonths: wholeNumber({ min: 1, max: 120, label: "the warranty" }),
  promotionExcluded: z.boolean(),
  vatExempt: z.boolean(),
  shelfLifeDays: wholeNumber({ min: 1, max: 3650, label: "the shelf life" }),
  isOnline: z.boolean(),
  courierSafe: z.boolean(),
  courierHazards: z.array(z.enum(COURIER_HAZARDS)),
  bstiLicenceNo: blankToNull(textSchema(60)),
  countryOfOrigin: blankToNull(countryCodeSchema),
  importer: blankToNull(textSchema(200)),
  ingredients: blankToNull(textSchema(2000)),
  allergens: blankToNull(textSchema(500)),
  storageCondition: z.string(),
  storageInstructions: blankToNull(textSchema(200)),
  bfsaNo: blankToNull(textSchema(60)),
  bfsaValidUntil: z.string(),
  restrictedClass: z.string(),
  isDrug: z.boolean(),
  drugClass: z.string(),
  drugGenericName: z.string(),
  drugStrength: blankToNull(textSchema(60)),
  drugDosageForm: blankToNull(textSchema(60)),
  drugDgdaRegNo: blankToNull(textSchema(40)),
  searchAliases: z.string().superRefine((value, ctx) => {
    const result = searchAliasesSchema.safeParse(splitAliases(value));
    if (!result.success)
      ctx.addIssue({
        code: "custom",
        message: result.error.issues[0]?.message ?? "Check the words",
      });
  }),
};

interface DrugFields {
  readonly isDrug: boolean;
  readonly drugClass: string;
  readonly drugGenericName: string;
  readonly drugStrength: string | null;
  readonly drugDosageForm: string | null;
  readonly drugDgdaRegNo: string | null;
  readonly trackExpiry: boolean;
}

/** 7.X1: the medicine part of the form as the API takes it (`null` for other goods). */
export function drugBody(values: DrugFields): DrugInfo | null {
  if (!values.isDrug) return null;
  return {
    drugClass: values.drugClass as DrugClass,
    genericName: values.drugGenericName.trim(),
    strength: values.drugStrength,
    dosageForm: values.drugDosageForm,
    dgdaRegNo: values.drugDgdaRegNo,
  };
}

/** 7.X1 (D-161): a medicine names its class and generic name and is always expiry-tracked. */
export function drugIssues(values: DrugFields): { path: keyof DrugFields; message: string }[] {
  if (!values.isDrug) return [];
  const issues: { path: keyof DrugFields; message: string }[] = [];
  if (!(DRUG_CLASSES as readonly string[]).includes(values.drugClass))
    issues.push({ path: "drugClass", message: "Choose the medicine class" });
  const generic = values.drugGenericName.trim();
  if (generic === "") issues.push({ path: "drugGenericName", message: "Enter the generic name" });
  else if (generic.length > 160)
    issues.push({ path: "drugGenericName", message: "Use at most 160 characters" });
  if (!values.trackExpiry)
    issues.push({ path: "trackExpiry", message: "Medicines are tracked by batch and expiry" });
  return issues;
}

/** Search words typed one per line or separated by commas. */
export function splitAliases(value: string): string[] {
  return value
    .split(/[\n,]/)
    .map((word) => word.trim())
    .filter(Boolean);
}

/** The first variant, entered with a new product (every product sells at least one SKU). */
const firstVariantShape = {
  variantName: z.string(),
  sku: blankToNull(skuSchema),
  pricePaisa: z.number({ error: "Enter the selling price" }).int().min(0).nullable(),
  mrpPaisa: z.number().int().positive().nullable(),
  barcodeMode: z.enum(["none", "printed", "generate"]),
  barcode: z.string(),
};

const createSchema = z
  .object({ ...productShape, ...firstVariantShape })
  .superRefine((values, ctx) => {
    for (const issue of drugIssues(values))
      ctx.addIssue({ code: "custom", path: [issue.path], message: issue.message });
    if (values.pricePaisa === null)
      ctx.addIssue({ code: "custom", path: ["pricePaisa"], message: "Enter the selling price" });
    if (
      values.pricePaisa !== null &&
      values.mrpPaisa !== null &&
      values.pricePaisa > values.mrpPaisa
    )
      ctx.addIssue({
        code: "custom",
        path: ["pricePaisa"],
        message: "The price cannot be above the MRP",
      });
    if (values.barcodeMode === "printed") {
      const result = barcodeCodeSchema.safeParse(values.barcode);
      if (!result.success)
        ctx.addIssue({
          code: "custom",
          path: ["barcode"],
          message: result.error.issues[0]?.message ?? "Check the barcode",
        });
    }
  });
const editSchema = z.object(productShape).superRefine((values, ctx) => {
  for (const issue of drugIssues(values))
    ctx.addIssue({ code: "custom", path: [issue.path], message: issue.message });
});
export type CreateInput = z.input<typeof createSchema>;
export type CreateOutput = z.output<typeof createSchema>;

const PRODUCT_FIELDS = [
  "name",
  "nameBn",
  "slug",
  "categoryId",
  "brandId",
  "description",
  "baseUnitId",
  "saleType",
  "vatRate",
  "hsCode",
  "trackExpiry",
  "trackSerial",
  "warrantyMonths",
  "promotionExcluded",
  "vatExempt",
  "shelfLifeDays",
  "isOnline",
  "courierSafe",
  "courierHazards",
  "bstiLicenceNo",
  "countryOfOrigin",
  "importer",
  "ingredients",
  "allergens",
  "storageCondition",
  "storageInstructions",
  "bfsaNo",
  "bfsaValidUntil",
  "restrictedClass",
  "isDrug",
  "drugClass",
  "drugGenericName",
  "drugStrength",
  "drugDosageForm",
  "drugDgdaRegNo",
  "searchAliases",
] as const;

const ALIASES = {
  vatRateBp: "vatRate",
  "variants.0.sku": "sku",
  "variants.0.name": "variantName",
  "variants.0.pricePaisa": "pricePaisa",
  "variants.0.mrpPaisa": "mrpPaisa",
  "variants.0.barcodes": "barcode",
  "variants.0.barcodes.0.code": "barcode",
  drug: "drugClass",
  "drug.drugClass": "drugClass",
  "drug.genericName": "drugGenericName",
  "drug.strength": "drugStrength",
  "drug.dosageForm": "drugDosageForm",
  "drug.dgdaRegNo": "drugDgdaRegNo",
} as const;

function productDefaults(product: ProductDto | null, vatRateBp: number): CreateInput {
  return {
    name: product?.name ?? "",
    nameBn: product?.nameBn ?? "",
    slug: product?.slug ?? "",
    categoryId: product?.category.id ?? "",
    brandId: product?.brand?.id ?? "",
    description: product?.description ?? "",
    baseUnitId: product?.baseUnit.id ?? "",
    saleType: product?.saleType ?? "piece",
    vatRate: formatPercent(product?.vatRateBp ?? vatRateBp, { symbol: false }),
    hsCode: product?.hsCode ?? "",
    trackExpiry: product?.trackExpiry ?? false,
    trackSerial: product?.trackSerial ?? false,
    warrantyMonths: product?.warrantyMonths == null ? "" : String(product.warrantyMonths),
    promotionExcluded: product?.promotionExcluded ?? false,
    vatExempt: product?.vatExempt ?? false,
    shelfLifeDays: product?.shelfLifeDays == null ? "" : String(product.shelfLifeDays),
    isOnline: product?.isOnline ?? false,
    courierSafe: product?.courierSafe ?? true,
    courierHazards: [...(product?.courierHazards ?? [])],
    bstiLicenceNo: product?.bstiLicenceNo ?? "",
    countryOfOrigin: product?.countryOfOrigin ?? "",
    importer: product?.importer ?? "",
    ingredients: product?.ingredients ?? "",
    allergens: product?.allergens ?? "",
    storageCondition: product?.storageCondition ?? "",
    storageInstructions: product?.storageInstructions ?? "",
    bfsaNo: product?.bfsaNo ?? "",
    bfsaValidUntil: product?.bfsaValidUntil ?? "",
    restrictedClass: product?.restrictedClass ?? "",
    isDrug: Boolean(product?.drug),
    drugClass: product?.drug?.drugClass ?? "",
    drugGenericName: product?.drug?.genericName ?? "",
    drugStrength: product?.drug?.strength ?? "",
    drugDosageForm: product?.drug?.dosageForm ?? "",
    drugDgdaRegNo: product?.drug?.dgdaRegNo ?? "",
    searchAliases: (product?.searchAliases ?? []).join("\n"),
    variantName: "",
    sku: "",
    pricePaisa: null,
    mrpPaisa: null,
    barcodeMode: "none",
    barcode: "",
  };
}

/** The product part of a submitted form, as the API takes it. */
function productBody(values: z.output<typeof editSchema>) {
  return {
    name: values.name,
    nameBn: values.nameBn,
    categoryId: values.categoryId,
    brandId: values.brandId === "" ? null : values.brandId,
    description: values.description,
    vatRateBp: values.vatRate,
    hsCode: values.hsCode,
    trackExpiry: values.trackExpiry,
    trackSerial: values.trackSerial,
    warrantyMonths: values.warrantyMonths,
    promotionExcluded: values.promotionExcluded,
    vatExempt: values.vatExempt,
    shelfLifeDays: values.shelfLifeDays,
    isOnline: values.isOnline,
    courierSafe: values.courierSafe,
    courierHazards: values.courierHazards,
    bstiLicenceNo: values.bstiLicenceNo,
    countryOfOrigin: values.countryOfOrigin,
    importer: values.importer,
    ingredients: values.ingredients,
    allergens: values.allergens,
    storageCondition:
      values.storageCondition === ""
        ? null
        : (values.storageCondition as (typeof STORAGE_CONDITIONS)[number]),
    storageInstructions: values.storageInstructions,
    bfsaNo: values.bfsaNo,
    bfsaValidUntil: values.bfsaValidUntil || null,
    restrictedClass:
      values.restrictedClass === "" ? null : (values.restrictedClass as RestrictedClass),
    drug: drugBody(values),
    searchAliases: splitAliases(values.searchAliases),
  };
}

/** Values a new product starts from, e.g. a supplier's proposal (SUP-13). */
export interface ProductPrefill {
  readonly name: string;
  readonly description: string | null;
  readonly shelfLifeDays: number | null;
  readonly mrpPaisa: number | null;
  readonly barcode: string | null;
}

function prefilled(defaults: CreateInput, prefill: ProductPrefill | undefined): CreateInput {
  if (!prefill) return defaults;
  return {
    ...defaults,
    name: prefill.name,
    description: prefill.description ?? "",
    shelfLifeDays: prefill.shelfLifeDays === null ? "" : String(prefill.shelfLifeDays),
    trackExpiry: prefill.shelfLifeDays !== null,
    mrpPaisa: prefill.mrpPaisa,
    barcodeMode: prefill.barcode ? "printed" : "none",
    barcode: prefill.barcode ?? "",
  };
}

/**
 * CAT-02, CAT-04, CAT-16: the product form — identity, how it is sold, VAT and the label
 * details the law asks for. A new product also gets its first variant (SKU, price, barcode).
 */
export function ProductForm({
  product,
  prefill,
  onCreated,
  onCancel,
}: {
  product?: ProductDto;
  /** A new product's starting values. */
  prefill?: ProductPrefill;
  /** Where a new product goes once added; its page by default. */
  onCreated?: (created: { productId: string; variantId: string }) => void;
  /** Cancel in a quick-create dialog (05 §6a); back to the list by default. */
  onCancel?: () => void;
}) {
  const router = useRouter();
  const { can } = useSession();
  const business = useBusiness();
  const categories = useAllCategories("all");
  const brands = useAllBrands("all");
  const units = useAllUnits("all");
  const create = useCreateProduct();
  const update = useProductMutation(product?.id);
  const current = product ?? null;
  const canEdit = current ? can("product.update") : can("product.create");
  // AUTH-16 (D-189): an existing product's VAT changes only through an approved request.
  const vatApproval = useVatApprovalOn();
  const vatLocked = current !== null && vatApproval;
  const [id] = useState(() => uuidv7());
  const [variantId] = useState(() => uuidv7());
  const [saved, setSaved] = useState(false);
  const [moneyErrors, setMoneyErrors] = useState<{ price?: string; mrp?: string }>({});
  const [formError, setFormError] = useState<{ message: string; requestId: string | null } | null>(
    null,
  );
  const form = useForm<CreateInput, unknown, CreateOutput>({
    resolver: zodResolver(current ? (editSchema as unknown as typeof createSchema) : createSchema),
    defaultValues: prefilled(
      productDefaults(current, business.data?.defaultVatRateBp ?? 1500),
      current ? undefined : prefill,
    ),
  });
  const { errors, isDirty } = form.formState;
  const [
    barcodeMode,
    trackExpiry,
    categoryId,
    brandId,
    restrictedClass,
    saleType,
    trackSerial,
    isDrug,
    drugClass,
  ] = useWatch({
    control: form.control,
    name: [
      "barcodeMode",
      "trackExpiry",
      "categoryId",
      "brandId",
      "restrictedClass",
      "saleType",
      "trackSerial",
      "isDrug",
      "drugClass",
    ],
  });

  // Inactive choices stay listed only while this product still uses them.
  const categoryChoices = categoryOptions(
    (categories.data ?? []).filter((item) => item.isActive || item.id === categoryId),
  );
  const brandChoices = (brands.data ?? [])
    .filter((item) => item.isActive || item.id === brandId)
    .map((item) => ({ value: item.id, label: item.name }));
  const unitChoices = (units.data ?? [])
    .filter((item) => item.isActive || item.id === current?.baseUnit.id)
    .map((item) => ({ value: item.id, label: `${item.name} (${item.code})` }));

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    if (moneyErrors.price || moneyErrors.mrp) return;
    const body = productBody(values);
    try {
      if (current) {
        const changes = changedValues(body, {
          ...current,
          brandId: current.brand?.id ?? null,
          categoryId: current.category.id,
        });
        if (values.slug && values.slug !== current.slug)
          Object.assign(changes, { slug: values.slug });
        if (Object.keys(changes).length > 0)
          await update.mutateAsync({
            method: "patch",
            path: `/products/${current.id}`,
            body: { ...changes, ifUnmodifiedSince: current.updatedAt },
          });
        toast.success("Product saved");
      } else {
        const created = await create.mutateAsync({
          id,
          ...body,
          ...(values.slug ? { slug: values.slug } : {}),
          baseUnitId: values.baseUnitId,
          saleType: values.saleType,
          variants: [
            {
              id: variantId,
              ...(values.sku ? { sku: values.sku } : {}),
              name: values.variantName.trim() || values.name,
              pricePaisa: values.pricePaisa,
              mrpPaisa: values.mrpPaisa,
              isDefault: true,
              barcodes:
                values.barcodeMode === "printed"
                  ? [{ code: values.barcode.trim(), isPrimary: true }]
                  : values.barcodeMode === "generate"
                    ? [{ generate: true, isPrimary: true }]
                    : [],
            },
          ],
        });
        setSaved(true);
        toast.success(`${created.name} added`);
        if (onCreated) onCreated({ productId: created.id, variantId });
        else router.push(`/products/${created.id}`);
      }
    } catch (error) {
      const message = isStale(error)
        ? "Someone else changed this product. Reload the page to see the latest details."
        : applyServerErrors(
            error,
            form.setError,
            [...PRODUCT_FIELDS, "sku", "variantName", "pricePaisa", "mrpPaisa", "barcode"],
            ALIASES,
          );
      if (message)
        setFormError({ message, requestId: error instanceof ApiError ? error.requestId : null });
    }
  });

  const pending = create.isPending || update.isPending;
  const text = (name: (typeof PRODUCT_FIELDS)[number], extra: Record<string, unknown> = {}) => ({
    ...describedBy(`product-${name}`, errors[name]?.message),
    ...form.register(name),
    autoComplete: "off",
    disabled: !canEdit,
    ...extra,
  });

  return (
    <FormLayout
      onSubmit={onSubmit}
      dirty={isDirty && !saved}
      pending={pending}
      submitLabel={current ? "Save product" : "Add product"}
      onCancel={onCancel ?? (current ? undefined : () => router.push("/products"))}
      error={
        <FormError message={formError?.message ?? null} requestId={formError?.requestId ?? null} />
      }
    >
      {canEdit ? null : (
        <ViewOnlyNotice permission={current ? "product.update" : "product.create"} />
      )}
      <FormSection title="Product" description="What it is and where it sits in the catalog.">
        <Field
          id="product-name"
          label="Name"
          required
          hint="As customers know it, e.g. Miniket rice 5 kg."
          error={errors.name?.message}
          className="md:col-span-2"
        >
          <Input {...text("name", { maxLength: 160 })} />
        </Field>
        <Field
          id="product-nameBn"
          label="Bangla name"
          hint="Optional. Printed on shelf and repack labels as a picture, so every label printer can print it."
          error={errors.nameBn?.message}
          className="md:col-span-2"
        >
          <Input {...text("nameBn", { maxLength: 160, lang: "bn" })} />
        </Field>
        <Field id="product-categoryId" label="Category" required error={errors.categoryId?.message}>
          <Controller
            control={form.control}
            name="categoryId"
            render={({ field }) => (
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <SelectControl
                    id="product-categoryId"
                    value={field.value}
                    onChange={field.onChange}
                    placeholder={categories.isPending ? "Loading…" : "Choose a category"}
                    options={categoryChoices}
                    disabled={!canEdit}
                    invalid={Boolean(errors.categoryId)}
                    describedById={errors.categoryId ? "product-categoryId-error" : undefined}
                  />
                </div>
                {canEdit ? (
                  <LazyQuickCreateButton
                    entity="category"
                    onCreated={(created) => field.onChange(created.id)}
                  />
                ) : null}
              </div>
            )}
          />
        </Field>
        <Field id="product-brandId" label="Brand" error={errors.brandId?.message}>
          <Controller
            control={form.control}
            name="brandId"
            render={({ field }) => (
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <SelectControl
                    id="product-brandId"
                    value={field.value}
                    onChange={field.onChange}
                    placeholder="No brand"
                    noneLabel="No brand"
                    options={brandChoices}
                    disabled={!canEdit}
                  />
                </div>
                {canEdit ? (
                  <LazyQuickCreateButton
                    entity="brand"
                    onCreated={(created) => field.onChange(created.id)}
                  />
                ) : null}
              </div>
            )}
          />
        </Field>
        <Field
          id="product-description"
          label="Description"
          hint="Shown on the storefront."
          error={errors.description?.message}
          className="md:col-span-2"
        >
          <Textarea {...text("description", { maxLength: 4000 })} />
        </Field>
      </FormSection>

      <FormSection
        title="How it is sold"
        description={
          current
            ? "The stock unit and the way it is sold are fixed once the product exists: stock is counted in them."
            : "Choose carefully: stock is counted in this unit and it cannot change later."
        }
      >
        <Field
          id="product-baseUnitId"
          label="Stock unit"
          required
          hint="Pieces, kg or litres. Cartons and dozens are added as packs."
          error={errors.baseUnitId?.message}
        >
          <Controller
            control={form.control}
            name="baseUnitId"
            render={({ field }) => (
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <SelectControl
                    id="product-baseUnitId"
                    value={field.value}
                    onChange={field.onChange}
                    placeholder={units.isPending ? "Loading…" : "Choose a unit"}
                    options={unitChoices}
                    disabled={!canEdit || current !== null}
                    invalid={Boolean(errors.baseUnitId)}
                    describedById={
                      errors.baseUnitId ? "product-baseUnitId-error" : "product-baseUnitId-hint"
                    }
                  />
                </div>
                {canEdit && current === null ? (
                  <LazyQuickCreateButton
                    entity="unit"
                    onCreated={(created) => field.onChange(created.id)}
                  />
                ) : null}
              </div>
            )}
          />
        </Field>
        <Field id="product-saleType" label="Sold" required error={errors.saleType?.message}>
          <Controller
            control={form.control}
            name="saleType"
            render={({ field }) => (
              <SelectControl
                id="product-saleType"
                value={field.value}
                onChange={field.onChange}
                placeholder="Choose"
                options={SALE_TYPES.map((type) => ({ value: type, label: SALE_TYPE_LABELS[type] }))}
                disabled={!canEdit || current !== null}
              />
            )}
          />
        </Field>
        <Controller
          control={form.control}
          name="isOnline"
          render={({ field }) => (
            <SwitchRow
              id="product-isOnline"
              label="Sell online"
              description="Listed on the storefront and the app."
              checked={field.value}
              onCheckedChange={field.onChange}
              disabled={!canEdit}
            />
          )}
        />
        <Field
          id="product-slug"
          label="Web address name"
          hint="Made from the name when left empty."
          error={errors.slug?.message}
        >
          <Input
            {...text("slug", {
              maxLength: 120,
              autoCapitalize: "none",
              spellCheck: false,
              className: "font-mono",
            })}
          />
        </Field>
      </FormSection>

      <CourierSection control={form.control} canEdit={canEdit} product={current} />

      <FormSection
        title="VAT"
        description="Shelf prices include VAT; the VAT in each price is worked out from this rate."
      >
        <Field
          id="product-vatRate"
          label="VAT rate (%)"
          required
          hint={
            vatLocked
              ? "Changed through a VAT change request (below)."
              : `The business standard is ${formatPercent(business.data?.defaultVatRateBp ?? 1500)}.`
          }
          error={errors.vatRate?.message}
        >
          <Input
            {...text("vatRate", {
              inputMode: "decimal",
              className: "tabular-nums",
              ...(vatLocked ? { readOnly: true } : {}),
            })}
          />
        </Field>
        <Field
          id="product-hsCode"
          label="HS code"
          hint="4 to 10 digits, from the customs tariff."
          error={errors.hsCode?.message}
        >
          <Input {...text("hsCode", { inputMode: "numeric", className: "font-mono" })} />
        </Field>
        <Controller
          control={form.control}
          name="vatExempt"
          render={({ field }) => (
            <SwitchRow
              id="product-vatExempt"
              label="VAT exempt"
              description="Exempt from VAT by law (VAT-17), not just 0 %: no VAT is charged and its sales are kept apart for the VAT return."
              checked={field.value}
              onCheckedChange={field.onChange}
              disabled={!canEdit || vatLocked}
            />
          )}
        />
        {current && vatLocked ? (
          <div className="sm:col-span-2">
            <ProductVatRequest
              product={{
                id: current.id,
                name: current.name,
                vatRateBp: current.vatRateBp,
                vatExempt: current.vatExempt ?? false,
              }}
            />
          </div>
        ) : null}
      </FormSection>

      <FormSection
        title="Expiry"
        description="Batches and expiry dates are recorded when goods are received."
      >
        <Controller
          control={form.control}
          name="trackExpiry"
          render={({ field }) => (
            <SwitchRow
              id="product-trackExpiry"
              label="Track batches and expiry"
              description="Receiving asks for the expiry date; stock is sold first-expiry-first-out."
              checked={field.value}
              onCheckedChange={field.onChange}
              disabled={!canEdit}
            />
          )}
        />
        {errors.trackExpiry?.message ? (
          <p role="alert" className="text-sm text-destructive-strong">
            {errors.trackExpiry.message}
          </p>
        ) : null}
        <Controller
          control={form.control}
          name="promotionExcluded"
          render={({ field }) => (
            <SwitchRow
              id="product-promotionExcluded"
              label="No promotions"
              description="No promotion or member discount applies to this product (PRC-17). Its category can also exclude it."
              checked={field.value}
              onCheckedChange={field.onChange}
              disabled={!canEdit}
            />
          )}
        />
        <Field
          id="product-shelfLifeDays"
          label="Shelf life (days)"
          hint={trackExpiry ? "Suggests the expiry date when goods are received." : "Optional."}
          error={errors.shelfLifeDays?.message}
        >
          <Input {...text("shelfLifeDays", { inputMode: "numeric", className: "tabular-nums" })} />
        </Field>
      </FormSection>

      <FormSection
        title="Serials and warranty"
        description="Phones, appliances and electronics: each piece is received and sold by its serial or IMEI, and the warranty slip prints its end date."
      >
        <Controller
          control={form.control}
          name="trackSerial"
          render={({ field }) => (
            <SwitchRow
              id="product-trackSerial"
              label="Sold by serial / IMEI"
              description={
                saleType === "piece"
                  ? "Receiving asks for the serial of every piece; the counter scans it at sale and return."
                  : "Only for products sold by the piece."
              }
              checked={field.value}
              onCheckedChange={field.onChange}
              disabled={!canEdit || (saleType !== "piece" && !field.value)}
            />
          )}
        />
        {errors.trackSerial?.message ? (
          <p role="alert" className="text-sm text-destructive-strong">
            {errors.trackSerial.message}
          </p>
        ) : null}
        <Field
          id="product-warrantyMonths"
          label="Warranty (months)"
          hint={
            trackSerial
              ? "Printed on the warranty slip: sale date plus these months."
              : "Optional; up to 120."
          }
          error={errors.warrantyMonths?.message}
        >
          <Input {...text("warrantyMonths", { inputMode: "numeric", className: "tabular-nums" })} />
        </Field>
      </FormSection>

      <FormSection
        title="Label and compliance"
        description="What the BSTI and food-safety rules require on the pack and the storefront."
      >
        <Field
          id="product-bstiLicenceNo"
          label="BSTI licence number"
          error={errors.bstiLicenceNo?.message}
        >
          <Input {...text("bstiLicenceNo", { maxLength: 60 })} />
        </Field>
        <Field
          id="product-countryOfOrigin"
          label="Country of origin"
          hint="Two-letter code, e.g. BD or IN."
          error={errors.countryOfOrigin?.message}
        >
          <Input
            {...text("countryOfOrigin", {
              maxLength: 2,
              autoCapitalize: "characters",
              className: "font-mono uppercase",
            })}
          />
        </Field>
        <Field
          id="product-importer"
          label="Importer"
          hint="For imported goods."
          error={errors.importer?.message}
          className="md:col-span-2"
        >
          <Input {...text("importer", { maxLength: 200 })} />
        </Field>
        <Field id="product-storageCondition" label="Storage">
          <Controller
            control={form.control}
            name="storageCondition"
            render={({ field }) => (
              <SelectControl
                id="product-storageCondition"
                value={field.value}
                onChange={field.onChange}
                placeholder="Not set"
                noneLabel="Not set"
                options={STORAGE_CONDITIONS.map((value) => ({
                  value,
                  label: STORAGE_CONDITION_LABELS[value],
                }))}
                disabled={!canEdit}
              />
            )}
          />
        </Field>
        <Field
          id="product-storageInstructions"
          label="Storage instructions"
          error={errors.storageInstructions?.message}
        >
          <Input {...text("storageInstructions", { maxLength: 200 })} />
        </Field>
        <Field
          id="product-ingredients"
          label="Ingredients"
          error={errors.ingredients?.message}
          className="md:col-span-2"
        >
          <Textarea {...text("ingredients", { maxLength: 2000 })} />
        </Field>
        <Field
          id="product-allergens"
          label="Allergens"
          hint="e.g. Contains milk and nuts."
          error={errors.allergens?.message}
          className="md:col-span-2"
        >
          <Input {...text("allergens", { maxLength: 500 })} />
        </Field>
        <Field
          id="product-bfsaNo"
          label="BFSA registration number"
          hint="Food products: printed on repack labels, which cannot print without it."
          error={errors.bfsaNo?.message}
        >
          <Input {...text("bfsaNo", { maxLength: 60 })} />
        </Field>
        <Field
          id="product-bfsaValidUntil"
          label="Registration valid until"
          hint="Repack labels are refused after this date."
          error={errors.bfsaValidUntil?.message}
        >
          <Input {...text("bfsaValidUntil", { type: "date" })} />
        </Field>
        <Field
          id="product-restrictedClass"
          label="Restricted class"
          hint={
            restrictedClass === "tobacco"
              ? "Hidden online; not sold at branches flagged near a school or hospital."
              : restrictedClass === "infant_formula"
                ? "Never discounted or promoted (breast-milk substitute law)."
                : restrictedClass === "banned_packaging"
                  ? "Cannot be ordered or received."
                  : "Most products have none."
          }
          error={errors.restrictedClass?.message}
        >
          <Controller
            control={form.control}
            name="restrictedClass"
            render={({ field }) => (
              <SelectControl
                id="product-restrictedClass"
                value={field.value}
                onChange={field.onChange}
                placeholder="None"
                noneLabel="None"
                options={RESTRICTED_CLASSES.map((value) => ({
                  value,
                  label: RESTRICTED_CLASS_LABELS[value],
                }))}
                disabled={!canEdit}
              />
            )}
          />
        </Field>
      </FormSection>

      <FormSection
        title="Medicine"
        description="Pharmacy module: medicines sell only at branches with the module on and a valid drug licence. Prescription-only and controlled medicines need a recorded prescription."
      >
        <Controller
          control={form.control}
          name="isDrug"
          render={({ field }) => (
            <SwitchRow
              id="product-isDrug"
              label="This is a medicine"
              description="Needs batch and expiry tracking; receiving asks for the batch and refuses short shelf life."
              checked={field.value}
              onCheckedChange={(checked) => {
                field.onChange(checked);
                if (checked && !form.getValues("trackExpiry"))
                  form.setValue("trackExpiry", true, { shouldDirty: true });
              }}
              disabled={!canEdit}
            />
          )}
        />
        {isDrug ? (
          <>
            <Field
              id="product-drugClass"
              label="Class"
              required
              hint={
                drugClass === "controlled"
                  ? "Narcotic or psychotropic: sold by a pharmacist on a prescription, written to the register."
                  : drugClass === "prescription"
                    ? "Sold by a pharmacist on a recorded prescription."
                    : drugClass === "otc"
                      ? "Sold over the counter at a licensed branch."
                      : undefined
              }
              error={errors.drugClass?.message}
            >
              <Controller
                control={form.control}
                name="drugClass"
                render={({ field }) => (
                  <SelectControl
                    id="product-drugClass"
                    value={field.value}
                    onChange={field.onChange}
                    placeholder="Choose the class"
                    options={DRUG_CLASSES.map((value) => ({
                      value,
                      label: DRUG_CLASS_LABELS[value],
                    }))}
                    disabled={!canEdit}
                    invalid={Boolean(errors.drugClass)}
                    describedById={errors.drugClass ? "product-drugClass-error" : undefined}
                  />
                )}
              />
            </Field>
            <Field
              id="product-drugGenericName"
              label="Generic name"
              required
              hint="e.g. Paracetamol."
              error={errors.drugGenericName?.message}
            >
              <Input {...text("drugGenericName", { maxLength: 160 })} />
            </Field>
            <Field
              id="product-drugStrength"
              label="Strength"
              hint="e.g. 500 mg or 120 mg/5 ml."
              error={errors.drugStrength?.message}
            >
              <Input {...text("drugStrength", { maxLength: 60 })} />
            </Field>
            <Field
              id="product-drugDosageForm"
              label="Dosage form"
              hint="e.g. Tablet, Syrup, Injection."
              error={errors.drugDosageForm?.message}
            >
              <Input {...text("drugDosageForm", { maxLength: 60 })} />
            </Field>
            <Field
              id="product-drugDgdaRegNo"
              label="DGDA registration (DAR) number"
              error={errors.drugDgdaRegNo?.message}
            >
              <Input {...text("drugDgdaRegNo", { maxLength: 40, className: "font-mono" })} />
            </Field>
          </>
        ) : null}
      </FormSection>

      <FormSection
        title="Search words"
        description="Other names people use for this product, so the POS and the storefront find it."
      >
        <Field
          id="product-searchAliases"
          label="Search words"
          hint={`One per line or separated by commas, e.g. alu, potato. Up to ${MAX_SEARCH_ALIASES}.`}
          error={errors.searchAliases?.message}
          className="md:col-span-2"
        >
          <Textarea {...text("searchAliases", { rows: 3 })} />
        </Field>
      </FormSection>

      {current ? null : (
        <FormSection
          title="First variant"
          description="The SKU that is sold. Add sizes or flavours as further variants on the product page."
        >
          <Field
            id="product-variantName"
            label="Variant name"
            hint="Leave empty to use the product name."
            error={errors.variantName?.message}
          >
            <Input
              {...describedBy("product-variantName", errors.variantName?.message)}
              {...form.register("variantName")}
              maxLength={120}
              autoComplete="off"
            />
          </Field>
          <Field
            id="product-sku"
            label="SKU"
            hint="Leave empty to get the next number (P000123)."
            error={errors.sku?.message}
          >
            <Input
              {...describedBy("product-sku", errors.sku?.message)}
              {...form.register("sku")}
              maxLength={40}
              autoComplete="off"
              autoCapitalize="characters"
              className="font-mono uppercase"
            />
          </Field>
          <Field
            id="product-pricePaisa"
            label="Selling price"
            required
            hint="VAT included."
            error={moneyErrors.price ?? errors.pricePaisa?.message}
          >
            <Controller
              control={form.control}
              name="pricePaisa"
              render={({ field }) => (
                <MoneyInput
                  {...describedBy(
                    "product-pricePaisa",
                    moneyErrors.price ?? errors.pricePaisa?.message,
                  )}
                  value={field.value === null ? null : paisa(field.value)}
                  onChange={(value: Paisa | null) => field.onChange(value)}
                  onInputError={(message) =>
                    setMoneyErrors((all) => ({ ...all, price: message ?? undefined }))
                  }
                />
              )}
            />
          </Field>
          <Field
            id="product-mrpPaisa"
            label="MRP"
            hint="The printed maximum retail price. Leave empty for loose goods without one."
            error={moneyErrors.mrp ?? errors.mrpPaisa?.message}
          >
            <Controller
              control={form.control}
              name="mrpPaisa"
              render={({ field }) => (
                <MoneyInput
                  {...describedBy("product-mrpPaisa", moneyErrors.mrp ?? errors.mrpPaisa?.message)}
                  value={field.value === null ? null : paisa(field.value)}
                  onChange={(value: Paisa | null) => field.onChange(value)}
                  onInputError={(message) =>
                    setMoneyErrors((all) => ({ ...all, mrp: message ?? undefined }))
                  }
                />
              )}
            />
          </Field>
          <Field id="product-barcodeMode" label="Barcode">
            <Controller
              control={form.control}
              name="barcodeMode"
              render={({ field }) => (
                <SelectControl
                  id="product-barcodeMode"
                  value={field.value}
                  onChange={field.onChange}
                  placeholder="Choose"
                  options={[
                    { value: "none", label: "No barcode yet" },
                    { value: "printed", label: "Printed on the pack" },
                    { value: "generate", label: "Make an in-house barcode" },
                  ]}
                />
              )}
            />
          </Field>
          {barcodeMode === "printed" ? (
            <Field
              id="product-barcode"
              label="Barcode number"
              required
              hint="Scan it or type it; EAN check digits are verified."
              error={errors.barcode?.message}
            >
              <Input
                {...describedBy("product-barcode", errors.barcode?.message)}
                {...form.register("barcode")}
                inputMode="numeric"
                autoComplete="off"
                className="font-mono"
              />
            </Field>
          ) : barcodeMode === "generate" ? (
            <Alert tone="info" title="An EAN-13 starting with 04 is made when you save">
              Print it from the product page with the label printer.
            </Alert>
          ) : null}
        </FormSection>
      )}
    </FormLayout>
  );
}

export function ProductNew() {
  const business = useBusiness();
  return (
    <>
      <PageHeader
        title="Add product"
        breadcrumbs={[{ label: "Products", href: "/products" }, { label: "Add" }]}
      />
      {/* The VAT default comes from the business profile, so wait for it before the form mounts. */}
      {business.isPending ? (
        <PageSkeleton />
      ) : (
        <ProductForm key={business.data?.defaultVatRateBp ?? "x"} />
      )}
    </>
  );
}
