"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  bdPhoneSchema,
  binSchema,
  businessDateOf,
  businessDateSchema,
  CONSIGNMENT_SHRINKAGE_BEARERS,
  emailSchema,
  formatPercentBp,
  parsePercentBp,
  paisa,
  supplierCodeSchema,
  textSchema,
  tinSchema,
  uuidv7,
  type ConsignmentShrinkageBearer,
  type Paisa,
  type SupplierDto,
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
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { isStale } from "@/features/settings/common";
import { ViewOnlyNotice } from "@/features/settings/view-only-notice";
import { useSession } from "@/features/auth/session";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { blankToNull, changedValues, wholeNumber } from "@/features/settings/form-values";
import { ApiError } from "@/lib/api";
import { formatPhone } from "@/lib/format";
import { useSupplierMutation } from "./api";

const formSchema = z
  .object({
    code: blankToNull(supplierCodeSchema),
    name: textSchema(160),
    legalName: blankToNull(textSchema(200)),
    contactPerson: blankToNull(textSchema(120)),
    phone: blankToNull(bdPhoneSchema),
    email: blankToNull(emailSchema),
    address: blankToNull(textSchema(500)),
    bin: blankToNull(binSchema),
    tin: blankToNull(tinSchema),
    psrValidUntil: blankToNull(businessDateSchema),
    tradeLicenceNo: blankToNull(textSchema(60)),
    tradeLicenceExpiresOn: blankToNull(businessDateSchema),
    drugLicenceNo: blankToNull(textSchema(60)),
    drugLicenceExpiresOn: blankToNull(businessDateSchema),
    bfsaRegNo: blankToNull(textSchema(60)),
    bfsaExpiresOn: blankToNull(businessDateSchema),
    bstiLicenceNo: blankToNull(textSchema(60)),
    bstiExpiresOn: blankToNull(businessDateSchema),
    paymentTermsDays: wholeNumber({ min: 0, max: 365, label: "the credit days" }),
    notes: blankToNull(textSchema(2000)),
    portalShowStock: z.boolean(),
    portalShareForecast: z.boolean(),
    isConsignment: z.boolean(),
    consignmentShrinkageBearer: z.enum(CONSIGNMENT_SHRINKAGE_BEARERS),
    /** The supplier's share of losses when shared, as typed ("40" = 40 %). */
    consignmentShare: z.string(),
    openingBalancePaisa: z.number().int().nullable(),
    openingBalanceDate: blankToNull(businessDateSchema),
  })
  .superRefine((values, context) => {
    if (!values.isConsignment || values.consignmentShrinkageBearer !== "shared") return;
    const bp = shareBp(values.consignmentShare);
    if (bp === null || bp <= 0 || bp >= 10_000)
      context.addIssue({
        code: "custom",
        path: ["consignmentShare"],
        message: "Give the supplier's share, above 0 and below 100 %",
      });
  });

/** "40" → 4000 basis points; null for anything that is not a percentage. */
function shareBp(text: string): number | null {
  try {
    return parsePercentBp(text);
  } catch {
    return null;
  }
}

/** D-159 (Q-SRM2): who pays for consignment goods lost in the shop. */
const BEARER_LABELS: Readonly<Record<ConsignmentShrinkageBearer, string>> = {
  store: "The shop pays for them, as if sold",
  supplier: "The supplier bears them (not billed)",
  shared: "Shared: the supplier bears a share",
};
type FormInput = z.input<typeof formSchema>;
type FormOutput = z.output<typeof formSchema>;

const FIELDS = [
  "code",
  "name",
  "legalName",
  "contactPerson",
  "phone",
  "email",
  "address",
  "bin",
  "tin",
  "psrValidUntil",
  "tradeLicenceNo",
  "tradeLicenceExpiresOn",
  "drugLicenceNo",
  "drugLicenceExpiresOn",
  "bfsaRegNo",
  "bfsaExpiresOn",
  "bstiLicenceNo",
  "bstiExpiresOn",
  "paymentTermsDays",
  "notes",
  "portalShowStock",
  "portalShareForecast",
  "isConsignment",
  "consignmentShrinkageBearer",
  "consignmentShare",
  "openingBalancePaisa",
  "openingBalanceDate",
] as const;

function defaults(supplier: SupplierDto | null): FormInput {
  return {
    code: supplier?.code ?? "",
    name: supplier?.name ?? "",
    legalName: supplier?.legalName ?? "",
    contactPerson: supplier?.contactPerson ?? "",
    phone: supplier?.phone ? formatPhone(supplier.phone) : "",
    email: supplier?.email ?? "",
    address: supplier?.address ?? "",
    bin: supplier?.bin ?? "",
    tin: supplier?.tin ?? "",
    psrValidUntil: supplier?.psrValidUntil ?? "",
    tradeLicenceNo: supplier?.tradeLicenceNo ?? "",
    tradeLicenceExpiresOn: supplier?.tradeLicenceExpiresOn ?? "",
    drugLicenceNo: supplier?.drugLicenceNo ?? "",
    drugLicenceExpiresOn: supplier?.drugLicenceExpiresOn ?? "",
    bfsaRegNo: supplier?.bfsaRegNo ?? "",
    bfsaExpiresOn: supplier?.bfsaExpiresOn ?? "",
    bstiLicenceNo: supplier?.bstiLicenceNo ?? "",
    bstiExpiresOn: supplier?.bstiExpiresOn ?? "",
    paymentTermsDays: String(supplier?.paymentTermsDays ?? 0),
    notes: supplier?.notes ?? "",
    portalShowStock: supplier?.portalShowStock ?? false,
    portalShareForecast: supplier?.portalShareForecast ?? false,
    isConsignment: supplier?.isConsignment ?? false,
    consignmentShrinkageBearer: supplier?.consignmentShrinkageBearer ?? "store",
    consignmentShare: supplier?.consignmentSupplierShareBp
      ? formatPercentBp(supplier.consignmentSupplierShareBp)
      : "",
    openingBalancePaisa: null,
    openingBalanceDate: businessDateOf(new Date()),
  };
}

/** PUR-01: the supplier master form, used to add a supplier and to edit one. */
export function SupplierForm({
  supplier,
  canEdit = true,
  initialName,
  onCreated,
  onCancel,
}: {
  supplier?: SupplierDto;
  canEdit?: boolean;
  /** A new supplier's name, e.g. what was typed in a picker (05 §6a). */
  initialName?: string;
  /** Where a new supplier goes once added; its page by default (05 §6a quick-create). */
  onCreated?: (created: SupplierDto) => void;
  onCancel?: () => void;
}) {
  const router = useRouter();
  const { can } = useSession();
  const mutation = useSupplierMutation();
  const current = supplier ?? null;
  const [id] = useState(() => uuidv7());
  const [saved, setSaved] = useState(false);
  const [moneyError, setMoneyError] = useState<string | null>(null);
  const [formError, setFormError] = useState<{ message: string; requestId: string | null } | null>(
    null,
  );
  const form = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      ...defaults(current),
      ...(current === null && initialName ? { name: initialName } : {}),
    },
  });
  const { errors, isDirty } = form.formState;
  const consignment = useWatch({ control: form.control, name: "isConsignment" });
  const bearer = useWatch({ control: form.control, name: "consignmentShrinkageBearer" });

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    if (moneyError) return;
    const {
      code,
      openingBalancePaisa,
      openingBalanceDate,
      paymentTermsDays,
      isConsignment,
      consignmentShrinkageBearer,
      consignmentShare,
      ...rest
    } = values;
    // The consignment mark and terms need their own permission: send them only when they apply.
    const master = {
      ...rest,
      paymentTermsDays: paymentTermsDays ?? 0,
      ...(isConsignment || current?.isConsignment ? { isConsignment } : {}),
      ...(isConsignment
        ? {
            consignmentShrinkageBearer,
            consignmentSupplierShareBp:
              consignmentShrinkageBearer === "shared" ? (shareBp(consignmentShare) ?? 0) : 0,
          }
        : {}),
    };
    try {
      if (current) {
        const changes = changedValues(master, { ...current });
        if (Object.keys(changes).length > 0)
          await mutation.mutateAsync({
            id: current.id,
            update: { ...changes, ifUnmodifiedSince: current.updatedAt },
          });
        toast.success("Supplier saved");
      } else {
        const created = await mutation.mutateAsync({
          id,
          create: {
            id,
            ...master,
            ...(code ? { code } : {}),
            ...(openingBalancePaisa !== null && openingBalancePaisa !== 0
              ? {
                  openingBalancePaisa,
                  ...(openingBalanceDate ? { openingBalanceDate } : {}),
                }
              : {}),
          },
        });
        setSaved(true);
        toast.success(`Supplier ${created.code} added`);
        if (onCreated) onCreated(created);
        else router.push(`/suppliers/${created.id}`);
      }
    } catch (error) {
      const message = isStale(error)
        ? "Someone else changed this supplier. Reload the page to see the latest details."
        : applyServerErrors(error, form.setError, FIELDS);
      if (message)
        setFormError({ message, requestId: error instanceof ApiError ? error.requestId : null });
    }
  });

  return (
    <FormLayout
      onSubmit={onSubmit}
      dirty={isDirty && !saved}
      pending={mutation.isPending}
      submitLabel={current ? "Save supplier" : "Add supplier"}
      onCancel={onCancel ?? (current ? undefined : () => router.push("/suppliers"))}
      error={
        <FormError message={formError?.message ?? null} requestId={formError?.requestId ?? null} />
      }
    >
      {canEdit ? null : <ViewOnlyNotice permission="supplier.manage" />}
      <FormSection title="Supplier" description="How the supplier appears on orders and payments.">
        <Field
          id="supplier-name"
          label="Name"
          required
          error={errors.name?.message}
          className="md:col-span-2"
        >
          <Input
            {...describedBy("supplier-name", errors.name?.message)}
            {...form.register("name")}
            maxLength={160}
            autoComplete="off"
            disabled={!canEdit}
          />
        </Field>
        <Field
          id="supplier-code"
          label="Code"
          hint={
            current
              ? "Cannot change."
              : "Leave empty to get the next code (S00012), or use 2–12 letters, digits or dashes."
          }
          error={errors.code?.message}
        >
          <Input
            {...describedBy("supplier-code", errors.code?.message)}
            {...form.register("code")}
            maxLength={12}
            autoComplete="off"
            autoCapitalize="characters"
            className="font-mono uppercase"
            disabled={current !== null || !canEdit}
          />
        </Field>
        <Field
          id="supplier-legal"
          label="Legal name"
          hint="As on the VAT registration, if different."
          error={errors.legalName?.message}
        >
          <Input
            {...describedBy("supplier-legal", errors.legalName?.message)}
            {...form.register("legalName")}
            maxLength={200}
            autoComplete="off"
            disabled={!canEdit}
          />
        </Field>
      </FormSection>

      <FormSection title="Contact">
        <Field id="supplier-contact" label="Contact person" error={errors.contactPerson?.message}>
          <Input
            {...describedBy("supplier-contact", errors.contactPerson?.message)}
            {...form.register("contactPerson")}
            maxLength={120}
            autoComplete="off"
            disabled={!canEdit}
          />
        </Field>
        <Field
          id="supplier-phone"
          label="Phone"
          hint="e.g. 01712-345678 or 02-9123456"
          error={errors.phone?.message}
        >
          <Input
            {...describedBy("supplier-phone", errors.phone?.message)}
            {...form.register("phone")}
            type="tel"
            inputMode="tel"
            autoComplete="off"
            disabled={!canEdit}
          />
        </Field>
        <Field id="supplier-email" label="E-mail" error={errors.email?.message}>
          <Input
            {...describedBy("supplier-email", errors.email?.message)}
            {...form.register("email")}
            type="email"
            autoComplete="off"
            disabled={!canEdit}
          />
        </Field>
        <Field
          id="supplier-address"
          label="Address"
          error={errors.address?.message}
          className="md:col-span-2"
        >
          <Textarea
            {...describedBy("supplier-address", errors.address?.message)}
            {...form.register("address")}
            maxLength={500}
            disabled={!canEdit}
          />
        </Field>
      </FormSection>

      <FormSection
        title="Registration and licences"
        description="BIN is needed to claim input VAT on this supplier’s Mushak-6.3 invoices. Expiry dates drive the reminders before a licence lapses; the supplier can ask to update them from the portal."
      >
        <Field
          id="supplier-bin"
          label="BIN"
          hint="9 digits, or 13 with the unit suffix"
          error={errors.bin?.message}
        >
          <Input
            {...describedBy("supplier-bin", errors.bin?.message)}
            {...form.register("bin")}
            inputMode="numeric"
            autoComplete="off"
            className="font-mono"
            disabled={!canEdit}
          />
        </Field>
        <Field id="supplier-tin" label="e-TIN" hint="12 digits" error={errors.tin?.message}>
          <Input
            {...describedBy("supplier-tin", errors.tin?.message)}
            {...form.register("tin")}
            inputMode="numeric"
            autoComplete="off"
            className="font-mono"
            disabled={!canEdit}
          />
        </Field>
        <Field
          id="supplier-psr"
          label="PSR valid until"
          hint="Proof of submission of the income tax return. Without one that covers the payment, TDS is withheld at the higher rate."
          error={errors.psrValidUntil?.message}
        >
          <Input
            {...describedBy("supplier-psr", errors.psrValidUntil?.message)}
            {...form.register("psrValidUntil")}
            type="date"
            disabled={!canEdit}
          />
        </Field>
        <Field
          id="supplier-licence"
          label="Trade licence number"
          error={errors.tradeLicenceNo?.message}
        >
          <Input
            {...describedBy("supplier-licence", errors.tradeLicenceNo?.message)}
            {...form.register("tradeLicenceNo")}
            maxLength={60}
            autoComplete="off"
            disabled={!canEdit}
          />
        </Field>
        <Field
          id="supplier-licence-expiry"
          label="Trade licence expires"
          error={errors.tradeLicenceExpiresOn?.message}
        >
          <Input
            {...describedBy("supplier-licence-expiry", errors.tradeLicenceExpiresOn?.message)}
            {...form.register("tradeLicenceExpiresOn")}
            type="date"
            disabled={!canEdit}
          />
        </Field>
        <Field
          id="supplier-drug-licence"
          label="Drug licence number"
          hint="Wholesale drug licence (DGDA). Medicines are received only while it is in force."
          error={errors.drugLicenceNo?.message}
        >
          <Input
            {...describedBy("supplier-drug-licence", errors.drugLicenceNo?.message)}
            {...form.register("drugLicenceNo")}
            maxLength={60}
            autoComplete="off"
            disabled={!canEdit}
          />
        </Field>
        <Field
          id="supplier-drug-licence-expiry"
          label="Drug licence expires"
          error={errors.drugLicenceExpiresOn?.message}
        >
          <Input
            {...describedBy("supplier-drug-licence-expiry", errors.drugLicenceExpiresOn?.message)}
            {...form.register("drugLicenceExpiresOn")}
            type="date"
            disabled={!canEdit}
          />
        </Field>
        <Field
          id="supplier-bfsa"
          label="BFSA registration number"
          error={errors.bfsaRegNo?.message}
        >
          <Input
            {...describedBy("supplier-bfsa", errors.bfsaRegNo?.message)}
            {...form.register("bfsaRegNo")}
            maxLength={60}
            autoComplete="off"
            disabled={!canEdit}
          />
        </Field>
        <Field
          id="supplier-bfsa-expiry"
          label="BFSA registration expires"
          error={errors.bfsaExpiresOn?.message}
        >
          <Input
            {...describedBy("supplier-bfsa-expiry", errors.bfsaExpiresOn?.message)}
            {...form.register("bfsaExpiresOn")}
            type="date"
            disabled={!canEdit}
          />
        </Field>
        <Field id="supplier-bsti" label="BSTI licence number" error={errors.bstiLicenceNo?.message}>
          <Input
            {...describedBy("supplier-bsti", errors.bstiLicenceNo?.message)}
            {...form.register("bstiLicenceNo")}
            maxLength={60}
            autoComplete="off"
            disabled={!canEdit}
          />
        </Field>
        <Field
          id="supplier-bsti-expiry"
          label="BSTI licence expires"
          error={errors.bstiExpiresOn?.message}
        >
          <Input
            {...describedBy("supplier-bsti-expiry", errors.bstiExpiresOn?.message)}
            {...form.register("bstiExpiresOn")}
            type="date"
            disabled={!canEdit}
          />
        </Field>
      </FormSection>

      <FormSection title="Terms">
        <Field
          id="supplier-terms"
          label="Credit days"
          hint="Days to pay after receiving goods. 0 means cash on delivery."
          error={errors.paymentTermsDays?.message}
        >
          <Input
            {...describedBy("supplier-terms", errors.paymentTermsDays?.message)}
            {...form.register("paymentTermsDays")}
            inputMode="numeric"
            autoComplete="off"
            className="tabular-nums"
            disabled={!canEdit}
          />
        </Field>
        <Controller
          control={form.control}
          name="portalShowStock"
          render={({ field }) => (
            <SwitchRow
              id="supplier-portal-stock"
              label="Show stock in the supplier portal"
              description="Lets this supplier see current stock, sales, sell-through by branch and near-expiry batches of the products they supply."
              checked={field.value}
              onCheckedChange={field.onChange}
              disabled={!canEdit || !can("supplier.portal.manage")}
              className="self-start"
            />
          )}
        />
        <Controller
          control={form.control}
          name="portalShareForecast"
          render={({ field }) => (
            <SwitchRow
              id="supplier-portal-forecast"
              label="Share the forecast in the supplier portal"
              description="Lets this supplier see the demand forecast of their products and the orders the shop plans to place with them."
              checked={field.value}
              onCheckedChange={field.onChange}
              disabled={!canEdit || !can("supplier.portal.manage")}
              className="self-start"
            />
          )}
        />
        <Controller
          control={form.control}
          name="isConsignment"
          render={({ field }) => (
            <SwitchRow
              id="supplier-consignment"
              label="Supplies on consignment"
              description="Its goods stay the supplier's until sold: receipts are not bills and carry no VAT, and what is sold is settled periodically."
              checked={field.value}
              onCheckedChange={field.onChange}
              disabled={!canEdit || !can("consignment.manage")}
              className="self-start"
            />
          )}
        />
        {consignment ? (
          <>
            <Field
              id="supplier-shrinkage"
              label="Consignment goods lost in the shop"
              hint="Damage, theft, count losses and destruction of the supplier's goods, as agreed with them."
            >
              <Controller
                control={form.control}
                name="consignmentShrinkageBearer"
                render={({ field }) => (
                  <SelectControl
                    id="supplier-shrinkage"
                    value={field.value}
                    onChange={field.onChange}
                    placeholder="Choose"
                    disabled={!canEdit || !can("consignment.manage")}
                    options={CONSIGNMENT_SHRINKAGE_BEARERS.map((value) => ({
                      value,
                      label: BEARER_LABELS[value],
                    }))}
                  />
                )}
              />
            </Field>
            {bearer === "shared" ? (
              <Field
                id="supplier-share"
                label="The supplier bears (%)"
                required
                error={errors.consignmentShare?.message}
              >
                <Input
                  {...describedBy("supplier-share", errors.consignmentShare?.message)}
                  {...form.register("consignmentShare")}
                  inputMode="decimal"
                  disabled={!canEdit || !can("consignment.manage")}
                />
              </Field>
            ) : null}
          </>
        ) : null}
        <Field
          id="supplier-notes"
          label="Notes"
          hint="Delivery days, minimum order, anything staff should know."
          error={errors.notes?.message}
          className="md:col-span-2"
        >
          <Textarea
            {...describedBy("supplier-notes", errors.notes?.message)}
            {...form.register("notes")}
            maxLength={2000}
            disabled={!canEdit}
          />
        </Field>
      </FormSection>

      {current ? null : (
        <FormSection
          title="Opening balance"
          description="What you already owed this supplier when you started using the system. It cannot be edited later; corrections are separate entries."
        >
          <Field
            id="supplier-opening"
            label="Amount owed"
            hint="Leave empty for none. Use a minus amount if the supplier owes you."
            error={moneyError ?? errors.openingBalancePaisa?.message}
          >
            <Controller
              control={form.control}
              name="openingBalancePaisa"
              render={({ field }) => (
                <MoneyInput
                  {...describedBy(
                    "supplier-opening",
                    moneyError ?? errors.openingBalancePaisa?.message,
                  )}
                  value={field.value === null ? null : paisa(field.value)}
                  onChange={(value: Paisa | null) => field.onChange(value)}
                  onInputError={setMoneyError}
                  allowNegative
                />
              )}
            />
          </Field>
          <Field
            id="supplier-opening-date"
            label="As of"
            error={errors.openingBalanceDate?.message}
          >
            <Input
              {...describedBy("supplier-opening-date", errors.openingBalanceDate?.message)}
              {...form.register("openingBalanceDate")}
              type="date"
              max={businessDateOf(new Date())}
            />
          </Field>
        </FormSection>
      )}
    </FormLayout>
  );
}

export function SupplierNew() {
  return (
    <>
      <PageHeader
        title="Add supplier"
        breadcrumbs={[{ label: "Suppliers", href: "/suppliers" }, { label: "Add" }]}
      />
      <SupplierForm />
    </>
  );
}
