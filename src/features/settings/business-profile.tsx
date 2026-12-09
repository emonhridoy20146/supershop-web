"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  bdPhoneSchema,
  binSchema,
  emailSchema,
  FILE_PURPOSE_LIMITS,
  parsePercentBp,
  textSchema,
  tinSchema,
  websiteSchema,
  type BusinessDto,
} from "@supershop/shared";
import { ImageUp, Trash2 } from "lucide-react";
import Image from "next/image";
import { useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { applyServerErrors, describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { formatDate, formatPercent, formatPhone } from "@/lib/format";
import { useBusiness, useUpdateBusiness, useUpload } from "./api";
import { errorMessage, isStale } from "./common";
import { ViewOnlyNotice } from "./view-only-notice";
import { SwitchRow } from "./form-controls";
import { blankToNull, changedValues } from "./form-values";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const businessFormSchema = z.object({
  name: textSchema(120),
  legalName: blankToNull(textSchema(200)),
  address: blankToNull(textSchema(500)),
  phone: blankToNull(bdPhoneSchema),
  email: blankToNull(emailSchema),
  website: blankToNull(websiteSchema),
  tradeLicenceNo: blankToNull(textSchema(50)),
  bin: blankToNull(binSchema),
  tin: blankToNull(tinSchema),
  dbid: blankToNull(textSchema(50)),
  vatRegistered: z.boolean(),
  defaultVatRate: z.string().transform((value, ctx) => {
    try {
      return parsePercentBp(value);
    } catch {
      ctx.addIssue({ code: "custom", message: "Enter a rate from 0 to 100, e.g. 15 or 7.5" });
      return z.NEVER;
    }
  }),
  logo: z.object({ id: z.string(), url: z.string() }).nullable(),
});
type BusinessFormInput = z.input<typeof businessFormSchema>;

function toFormValues(business: BusinessDto): BusinessFormInput {
  return {
    name: business.name,
    legalName: business.legalName ?? "",
    address: business.address ?? "",
    phone: business.phone ? formatPhone(business.phone) : "",
    email: business.email ?? "",
    website: business.website ?? "",
    tradeLicenceNo: business.tradeLicenceNo ?? "",
    bin: business.bin ?? "",
    tin: business.tin ?? "",
    dbid: business.dbid ?? "",
    vatRegistered: business.vatRegistered,
    defaultVatRate: formatPercent(business.defaultVatRateBp, { symbol: false }),
    logo: business.logo,
  };
}

const TEXT_FIELDS = [
  "name",
  "legalName",
  "address",
  "phone",
  "email",
  "website",
  "tradeLicenceNo",
  "bin",
  "tin",
  "dbid",
] as const;

function LogoField({
  value,
  onChange,
  disabled,
}: {
  value: { id: string; url: string } | null;
  onChange: (value: { id: string; url: string } | null) => void;
  disabled: boolean;
}) {
  const upload = useUpload();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const limits = FILE_PURPOSE_LIMITS.business_logo;
  const choose = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (!limits.accept.includes(file.type)) {
      setError("Use a JPEG, PNG or WebP image");
      return;
    }
    if (file.size > limits.maxBytes) {
      setError(`The image is larger than ${limits.maxBytes / (1024 * 1024)} MB`);
      return;
    }
    try {
      const stored = await upload.mutateAsync({ purpose: "business_logo", file });
      onChange({ id: stored.id, url: stored.url });
    } catch (uploadError) {
      setError(errorMessage(uploadError));
    } finally {
      if (input.current) input.current.value = "";
    }
  };
  return (
    <div className="flex flex-col gap-2 md:col-span-2">
      <span className="text-sm font-medium">Logo</span>
      <div className="flex flex-wrap items-center gap-4">
        <div className="grid size-20 shrink-0 place-content-center overflow-hidden rounded-lg border bg-muted/40">
          {value ? (
            <Image
              src={value.url}
              alt="Business logo"
              width={80}
              height={80}
              unoptimized
              className="size-20 object-contain"
            />
          ) : (
            <ImageUp className="size-6 text-muted-foreground" aria-hidden />
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            type="file"
            accept={limits.accept.join(",")}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(event) => void choose(event.target.files?.[0])}
          />
          <Button
            variant="outline"
            disabled={disabled || upload.isPending}
            aria-busy={upload.isPending}
            onClick={() => input.current?.click()}
          >
            <ImageUp aria-hidden />
            {upload.isPending ? "Uploading…" : value ? "Replace logo" : "Upload logo"}
          </Button>
          {value ? (
            <Button variant="ghost" disabled={disabled} onClick={() => onChange(null)}>
              <Trash2 aria-hidden />
              Remove
            </Button>
          ) : null}
        </div>
      </div>
      {error ? (
        <p role="alert" className="text-xs font-medium text-destructive-strong">
          {error}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          Square JPEG, PNG or WebP, up to 5 MB. Printed on receipts and shown in the app.
        </p>
      )}
    </div>
  );
}

function BusinessForm({ business, canEdit }: { business: BusinessDto; canEdit: boolean }) {
  const update = useUpdateBusiness();
  const [formError, setFormError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const form = useForm({
    resolver: zodResolver(businessFormSchema),
    defaultValues: toFormValues(business),
  });
  const { errors, isDirty } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    setStale(false);
    const next = {
      name: values.name,
      legalName: values.legalName,
      logoFileId: values.logo?.id ?? null,
      address: values.address,
      phone: values.phone,
      email: values.email,
      website: values.website,
      bin: values.bin,
      tin: values.tin,
      tradeLicenceNo: values.tradeLicenceNo,
      dbid: values.dbid,
      vatRegistered: values.vatRegistered,
      defaultVatRateBp: values.defaultVatRate,
    };
    const changes = changedValues(next, { ...business, logoFileId: business.logo?.id ?? null });
    if (Object.keys(changes).length === 0) {
      form.reset(form.getValues());
      return;
    }
    try {
      await update.mutateAsync({ ...changes, ifUnmodifiedSince: business.updatedAt });
      toast.success("Business profile saved");
    } catch (error) {
      if (isStale(error)) setStale(true);
      setFormError(
        applyServerErrors(error, form.setError, [...TEXT_FIELDS, "vatRegistered"], {
          defaultVatRateBp: "defaultVatRate",
          logoFileId: "logo",
        }),
      );
    }
  });

  const text = (
    name: (typeof TEXT_FIELDS)[number],
    label: string,
    options: {
      hint?: string;
      required?: boolean;
      type?: string;
      inputMode?: "numeric" | "tel" | "email" | "url";
      autoComplete?: string;
    } = {},
  ) => (
    <Field
      id={`business-${name}`}
      label={label}
      hint={options.hint}
      error={errors[name]?.message}
      required={options.required}
    >
      <Input
        {...describedBy(`business-${name}`, errors[name]?.message)}
        {...form.register(name)}
        type={options.type ?? "text"}
        inputMode={options.inputMode}
        autoComplete={options.autoComplete ?? "off"}
        disabled={!canEdit}
      />
    </Field>
  );

  return (
    <FormLayout
      onSubmit={onSubmit}
      dirty={isDirty}
      pending={update.isPending}
      submitLabel="Save profile"
      onCancel={isDirty ? () => form.reset(toFormValues(business)) : undefined}
      error={
        <>
          {!canEdit ? <ViewOnlyNotice permission="business.update" /> : null}
          {stale ? (
            <Alert tone="warning" title="Someone else changed the profile while you were editing">
              <Button
                variant="link"
                className="h-auto p-0"
                onClick={() => window.location.reload()}
              >
                Reload to see their changes
              </Button>{" "}
              (your unsaved edits will be lost).
            </Alert>
          ) : (
            <FormError message={formError} />
          )}
        </>
      }
    >
      <FormSection
        title="Identity"
        description="How the shop appears on receipts, invoices and the storefront."
      >
        {text("name", "Trading name", { required: true, autoComplete: "organization" })}
        {text("legalName", "Legal name", { hint: "As on the trade licence, if different." })}
        <Controller
          control={form.control}
          name="logo"
          render={({ field }) => (
            <LogoField
              value={field.value}
              onChange={(value) => field.onChange(value)}
              disabled={!canEdit}
            />
          )}
        />
      </FormSection>
      <FormSection title="Contact">
        <Field
          id="business-address"
          label="Address"
          error={errors.address?.message}
          className="md:col-span-2"
        >
          <Textarea
            {...describedBy("business-address", errors.address?.message)}
            {...form.register("address")}
            rows={3}
            disabled={!canEdit}
            autoComplete="street-address"
          />
        </Field>
        {text("phone", "Phone", {
          type: "tel",
          inputMode: "tel",
          hint: "e.g. 01712-345678 or 02-9123456",
        })}
        {text("email", "E-mail", { type: "email", inputMode: "email" })}
        {text("website", "Website", {
          type: "url",
          inputMode: "url",
          hint: "Starting with https://",
        })}
      </FormSection>
      <FormSection
        title="Registration"
        description="Printed on VAT invoices (Mushak-6.3) and shown on the storefront (ONL-34). Branches with their own VAT registration set their BIN on the branch."
      >
        {text("tradeLicenceNo", "Trade licence number")}
        {text("bin", "BIN", { inputMode: "numeric", hint: "9 digits, or 13 with the unit suffix" })}
        {text("tin", "e-TIN", { inputMode: "numeric", hint: "12 digits" })}
        {text("dbid", "DBID", {
          hint: "Digital Business Identity for selling online; shown on the storefront",
        })}
      </FormSection>
      <FormSection
        title="VAT"
        description="Shelf prices and MRP always include VAT; the VAT in each price is worked out from the rate."
      >
        <Controller
          control={form.control}
          name="vatRegistered"
          render={({ field }) => (
            <SwitchRow
              id="business-vat-registered"
              label="VAT registered"
              description="Turn on once the business has a BIN; invoices then show VAT."
              checked={field.value}
              onCheckedChange={field.onChange}
              disabled={!canEdit}
              className="md:col-span-2"
            />
          )}
        />
        <Field
          id="business-vat-rate"
          label="Standard VAT rate (%)"
          hint="15% unless a product has its own rate."
          error={errors.defaultVatRate?.message}
        >
          <Input
            {...describedBy("business-vat-rate", errors.defaultVatRate?.message)}
            {...form.register("defaultVatRate")}
            inputMode="decimal"
            disabled={!canEdit}
            className="tabular-nums"
          />
        </Field>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Prices include VAT</span>
          <span className="flex h-11 items-center text-sm text-muted-foreground sm:h-9">
            Always (required by law for retail)
          </span>
        </div>
      </FormSection>
      <FormSection
        title="Financial year"
        description="Kept by accounting; shown here for reference."
      >
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Year starts</span>
          <span className="text-sm text-muted-foreground">
            1 {MONTHS[business.fiscalYearStartMonth - 1] ?? "July"}
          </span>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Books locked up to</span>
          <span className="text-sm text-muted-foreground">
            {business.periodLockDate ? formatDate(business.periodLockDate) : "Not locked"}
          </span>
        </div>
      </FormSection>
    </FormLayout>
  );
}

/** ORG-01 and ORG-05: the business profile and its tax settings. */
export function BusinessProfile() {
  const business = useBusiness();
  const { can } = useSession();
  return (
    <>
      <PageHeader
        title="Business profile"
        description="Your shop's name, logo, contact details, registration numbers and VAT."
        breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Business profile" }]}
      />
      {business.isPending ? (
        <PageSkeleton />
      ) : business.isError ? (
        <ErrorState error={business.error} onRetry={() => void business.refetch()} />
      ) : (
        <BusinessForm
          key={business.data.updatedAt}
          business={business.data}
          canEdit={can("business.update")}
        />
      )}
    </>
  );
}
