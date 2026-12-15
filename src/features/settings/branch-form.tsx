"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  BRANCH_FORMAT_LABELS,
  BRANCH_TYPE_LABELS,
  BRANCH_TYPES,
  BRANCH_FORMATS,
  BRANCH_SIZE_CLASS_LABELS,
  BRANCH_SIZE_CLASSES,
  bdPhoneSchema,
  binSchema,
  branchCodeSchema,
  branchLegalIssues,
  businessDateOf,
  businessDateSchema,
  closingRuleStatus,
  emailSchema,
  invoicePrefixSchema,
  openingHoursSchema,
  SENSITIVE_SITES,
  SHOP_CLOSING_TIME,
  textSchema,
  uuidv7,
  VAT_REGISTRATION_TYPE_LABELS,
  VAT_REGISTRATION_TYPES,
  type BranchDto,
  type OpeningHours,
  type SensitiveSite,
} from "@supershop/shared";
import { Copy, ExternalLink, Plus, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useFieldArray, useForm, useWatch, type Control } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { applyServerErrors, describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { mapLink, pointText, readPoint } from "@/features/maps/geo";
import { formatDate, formatPhone } from "@/lib/format";
import { useBranchMutation } from "./api";
import { regionLabel, useActiveRegions } from "./branches-list";
import { useLegalEntities } from "./legal-entity-api";
import { isStale } from "./common";
import { ViewOnlyNotice } from "./view-only-notice";
import { SelectControl, SwitchRow } from "./form-controls";
import { blankToNull, changedValues, wholeNumber } from "./form-values";

// Code-split (05 §11): the map search loads with the location section, not with the page.
const AddressSearch = dynamic(
  async () => (await import("@/features/store/address-search")).AddressSearch,
);

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** The Bangladeshi week starts on Saturday. */
const DAY_ORDER = [6, 0, 1, 2, 3, 4, 5];

const SENSITIVE_SITE_LABELS: Readonly<Record<SensitiveSite, string>> = {
  school: "Yes, a school",
  hospital: "Yes, a hospital",
  playground: "Yes, a playground",
};

const dayRowSchema = z.object({
  day: z.number(),
  open: z.boolean(),
  opens: z.string(),
  closes: z.string(),
});
type DayRow = z.infer<typeof dayRowSchema>;

function toOpeningHours(rows: readonly DayRow[]): OpeningHours {
  return rows.map((row) => ({
    day: row.day,
    closed: !row.open,
    opens: row.open ? row.opens : null,
    closes: row.open ? row.closes : null,
  }));
}

const branchFormSchema = z
  .object({
    code: z.string(),
    name: textSchema(120),
    address: blankToNull(textSchema(500)),
    phone: blankToNull(bdPhoneSchema),
    email: blankToNull(emailSchema),
    hoursSet: z.boolean(),
    hours: z.array(dayRowSchema),
    regionId: z.string(),
    /** ORG-13: empty is the main entity. */
    legalEntityId: z.string(),
    /** WMS-01: a shop with tills, or a warehouse (distribution centre) without. */
    type: z.enum(BRANCH_TYPES),
    format: z.string(),
    sizeClass: z.string(),
    sellingAreaSqft: wholeNumber({ min: 1, max: 10_000_000, label: "the selling area" }),
    hasFreshSection: z.boolean(),
    counterCount: wholeNumber({ min: 0, max: 200, label: "the number of counters" }),
    staffingTemplate: z.array(
      z.object({
        position: textSchema(60),
        headcount: wholeNumber({ min: 0, max: 1000, label: "the headcount" }),
      }),
    ),
    vatRegistrationType: z.string(),
    nearSensitiveSite: z.string(),
    bin: blankToNull(binSchema),
    vatRegisteredAddress: blankToNull(textSchema(500)),
    invoicePrefix: invoicePrefixSchema,
    closingRuleExempt: z.boolean(),
    closingRuleExemptionRef: blankToNull(textSchema(200)),
    closingRuleExemptUntil: blankToNull(businessDateSchema),
    /** INT-11 (D-171): "latitude, longitude", or empty for no pin. */
    location: z.string(),
  })
  .superRefine((values, ctx) => {
    const pin = values.location.trim() ? readPoint(values.location) : null;
    if (pin?.error) ctx.addIssue({ code: "custom", message: pin.error, path: ["location"] });
    if (values.hoursSet) {
      const result = openingHoursSchema.safeParse(toOpeningHours(values.hours));
      if (!result.success) {
        for (const issue of result.error.issues) {
          const index = typeof issue.path[0] === "number" ? issue.path[0] : 0;
          ctx.addIssue({
            code: "custom",
            message: issue.message,
            path: ["hours", index, "closes"],
          });
        }
      }
    }
    const positions = values.staffingTemplate.map((row) => row.position.toLowerCase());
    positions.forEach((position, index) => {
      if (positions.indexOf(position) !== index) {
        ctx.addIssue({
          code: "custom",
          message: "This position is listed twice",
          path: ["staffingTemplate", index, "position"],
        });
      }
    });
    for (const issue of branchLegalIssues({
      bin: values.bin,
      vatRegistrationType:
        values.vatRegistrationType === ""
          ? null
          : (values.vatRegistrationType as "central" | "unit"),
      closingRuleExempt: values.closingRuleExempt,
      closingRuleExemptionRef: values.closingRuleExemptionRef,
    })) {
      ctx.addIssue({ code: "custom", message: issue.message, path: [issue.path] });
    }
  });
type BranchFormInput = z.input<typeof branchFormSchema>;
type BranchFormOutput = z.output<typeof branchFormSchema>;

function defaultHours(): DayRow[] {
  return DAY_ORDER.map((day) => ({ day, open: true, opens: "09:00", closes: SHOP_CLOSING_TIME }));
}

function toFormValues(branch: BranchDto | null): BranchFormInput {
  const stored = new Map((branch?.openingHours ?? []).map((day) => [day.day, day]));
  return {
    code: branch?.code ?? "",
    name: branch?.name ?? "",
    address: branch?.address ?? "",
    phone: branch?.phone ? formatPhone(branch.phone) : "",
    email: branch?.email ?? "",
    hoursSet: (branch?.openingHours.length ?? 0) > 0 || branch === null,
    hours:
      stored.size === 7
        ? DAY_ORDER.map((day) => {
            const entry = stored.get(day);
            return {
              day,
              open: entry ? !entry.closed : true,
              opens: entry?.opens ?? "09:00",
              closes: entry?.closes ?? SHOP_CLOSING_TIME,
            };
          })
        : defaultHours(),
    regionId: branch?.region?.id ?? "",
    legalEntityId: branch?.legalEntity?.id ?? "",
    type: branch?.type ?? "store",
    format: branch?.format ?? "",
    sizeClass: branch?.sizeClass ?? "",
    sellingAreaSqft: branch?.sellingAreaSqft ? String(branch.sellingAreaSqft) : "",
    hasFreshSection: branch?.hasFreshSection ?? false,
    counterCount: String(branch?.counterCount ?? 0),
    staffingTemplate: (branch?.staffingTemplate ?? []).map((row) => ({
      position: row.position,
      headcount: String(row.headcount),
    })),
    vatRegistrationType: branch?.vatRegistrationType ?? "",
    nearSensitiveSite: branch?.nearSensitiveSite ?? "",
    bin: branch?.bin ?? "",
    vatRegisteredAddress: branch?.vatRegisteredAddress ?? "",
    invoicePrefix: branch?.invoicePrefix ?? "",
    closingRuleExempt: branch?.closingRule.exempt ?? false,
    closingRuleExemptionRef: branch?.closingRule.exemptionRef ?? "",
    closingRuleExemptUntil: branch?.closingRule.exemptUntil ?? "",
    location: branch?.location ? pointText(branch.location) : "",
  };
}

/** The request body both create and update send (update sends only what changed). */
function toBody(values: BranchFormOutput) {
  return {
    name: values.name,
    address: values.address,
    phone: values.phone,
    email: values.email,
    openingHours: values.hoursSet
      ? [...toOpeningHours(values.hours)].sort((a, b) => a.day - b.day)
      : [],
    regionId: values.regionId === "" ? null : values.regionId,
    ...(values.legalEntityId === "" ? {} : { legalEntityId: values.legalEntityId }),
    type: values.type,
    format: values.format === "" ? null : values.format,
    sizeClass: values.sizeClass === "" ? null : values.sizeClass,
    sellingAreaSqft: values.sellingAreaSqft,
    hasFreshSection: values.hasFreshSection,
    counterCount: values.counterCount ?? 0,
    staffingTemplate: values.staffingTemplate.map((row) => ({
      position: row.position,
      headcount: row.headcount ?? 0,
    })),
    vatRegistrationType: values.vatRegistrationType === "" ? null : values.vatRegistrationType,
    nearSensitiveSite:
      values.nearSensitiveSite === "" ? null : (values.nearSensitiveSite as SensitiveSite),
    bin: values.bin,
    vatRegisteredAddress: values.vatRegisteredAddress,
    invoicePrefix: values.invoicePrefix,
    closingRuleExempt: values.closingRuleExempt,
    closingRuleExemptionRef: values.closingRuleExemptionRef,
    closingRuleExemptUntil: values.closingRuleExemptUntil,
    location: values.location.trim() ? (readPoint(values.location).point ?? null) : null,
  };
}

function storedBody(branch: BranchDto) {
  return {
    ...branch,
    openingHours: [...branch.openingHours].sort((a, b) => a.day - b.day),
    regionId: branch.region?.id ?? null,
    ...(branch.legalEntity ? { legalEntityId: branch.legalEntity.id } : {}),
    closingRuleExempt: branch.closingRule.exempt,
    closingRuleExemptionRef: branch.closingRule.exemptionRef,
    closingRuleExemptUntil: branch.closingRule.exemptUntil,
    location: branch.location ?? null,
  };
}

const FORM_FIELDS = [
  "code",
  "name",
  "address",
  "phone",
  "email",
  "regionId",
  "legalEntityId",
  "type",
  "format",
  "sizeClass",
  "sellingAreaSqft",
  "hasFreshSection",
  "counterCount",
  "staffingTemplate",
  "vatRegistrationType",
  "nearSensitiveSite",
  "bin",
  "vatRegisteredAddress",
  "invoicePrefix",
  "closingRuleExempt",
  "closingRuleExemptionRef",
  "closingRuleExemptUntil",
  "location",
] as const;

function OpeningHoursEditor({
  control,
  disabled,
  errors,
}: {
  control: Control<BranchFormInput, unknown, BranchFormOutput>;
  disabled: boolean;
  errors: Record<number, string | undefined>;
}) {
  const { fields, update } = useFieldArray({ control, name: "hours" });
  const hours = useWatch({ control, name: "hours" });
  const copyFirst = () => {
    const first = hours[0];
    if (!first) return;
    fields.forEach((field, index) => {
      if (index > 0)
        update(index, {
          ...field,
          open: first.open,
          opens: first.opens,
          closes: first.closes,
          day: field.day,
        });
    });
  };
  return (
    <div className="flex flex-col gap-2 md:col-span-2">
      <ul className="flex flex-col divide-y rounded-md border">
        {fields.map((field, index) => {
          const row = hours[index] ?? field;
          const error = errors[index];
          const id = `hours-${field.day}`;
          return (
            <li
              key={field.id}
              className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:gap-4"
            >
              <div className="flex items-center justify-between gap-3 sm:w-48">
                <label htmlFor={`${id}-open`} className="text-sm font-medium">
                  {DAY_NAMES[field.day]}
                </label>
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                  {row.open ? "Open" : "Closed"}
                  <Controller
                    control={control}
                    name={`hours.${index}.open`}
                    render={({ field: open }) => (
                      <Switch
                        id={`${id}-open`}
                        checked={open.value}
                        onCheckedChange={open.onChange}
                        disabled={disabled}
                        aria-label={`Open on ${DAY_NAMES[field.day]}`}
                      />
                    )}
                  />
                </span>
              </div>
              {row.open ? (
                <div className="flex flex-1 flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <Controller
                      control={control}
                      name={`hours.${index}.opens`}
                      render={({ field: opens }) => (
                        <Input
                          type="time"
                          step={60}
                          aria-label={`Opens on ${DAY_NAMES[field.day]}`}
                          value={opens.value}
                          onChange={opens.onChange}
                          onBlur={opens.onBlur}
                          disabled={disabled}
                          className="sm:w-32"
                        />
                      )}
                    />
                    <span className="text-muted-foreground" aria-hidden>
                      –
                    </span>
                    <Controller
                      control={control}
                      name={`hours.${index}.closes`}
                      render={({ field: closes }) => (
                        <Input
                          type="time"
                          step={60}
                          aria-label={`Closes on ${DAY_NAMES[field.day]}`}
                          aria-invalid={error ? true : undefined}
                          aria-describedby={error ? `${id}-error` : undefined}
                          value={closes.value}
                          onChange={closes.onChange}
                          onBlur={closes.onBlur}
                          disabled={disabled}
                          className="sm:w-32"
                        />
                      )}
                    />
                  </div>
                  {error ? (
                    <p
                      id={`${id}-error`}
                      role="alert"
                      className="text-xs font-medium text-destructive-strong"
                    >
                      {error}
                    </p>
                  ) : null}
                </div>
              ) : (
                <span className="flex-1 text-sm text-muted-foreground">Closed all day</span>
              )}
            </li>
          );
        })}
      </ul>
      <div>
        <Button variant="outline" size="sm" onClick={copyFirst} disabled={disabled}>
          <Copy aria-hidden />
          Use {DAY_NAMES[fields[0]?.day ?? 6]}&rsquo;s hours for every day
        </Button>
      </div>
    </div>
  );
}

function StaffingTemplateEditor({
  control,
  register,
  errors,
  disabled,
}: {
  control: Control<BranchFormInput, unknown, BranchFormOutput>;
  register: ReturnType<typeof useForm<BranchFormInput, unknown, BranchFormOutput>>["register"];
  errors: { position?: { message?: string }; headcount?: { message?: string } }[] | undefined;
  disabled: boolean;
}) {
  const { fields, append, remove } = useFieldArray({ control, name: "staffingTemplate" });
  return (
    <div className="flex flex-col gap-2 md:col-span-2">
      <span className="text-sm font-medium">Staffing template</span>
      <p className="text-xs text-muted-foreground">
        Planned people per position; rosters use it later.
      </p>
      {fields.length === 0 ? (
        <p className="text-sm text-muted-foreground">No positions yet.</p>
      ) : null}
      <ul className="flex flex-col gap-2">
        {fields.map((field, index) => {
          const positionError = errors?.[index]?.position?.message;
          const headcountError = errors?.[index]?.headcount?.message;
          return (
            <li key={field.id} className="flex flex-wrap items-start gap-2">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <Input
                  aria-label="Position"
                  placeholder="e.g. Cashier"
                  {...register(`staffingTemplate.${index}.position`)}
                  aria-invalid={positionError ? true : undefined}
                  disabled={disabled}
                />
                {positionError ? (
                  <p role="alert" className="text-xs font-medium text-destructive-strong">
                    {positionError}
                  </p>
                ) : null}
              </div>
              <div className="flex w-24 flex-col gap-1">
                <Input
                  aria-label="Headcount"
                  inputMode="numeric"
                  {...register(`staffingTemplate.${index}.headcount`)}
                  aria-invalid={headcountError ? true : undefined}
                  disabled={disabled}
                  className="tabular-nums"
                />
                {headcountError ? (
                  <p role="alert" className="text-xs font-medium text-destructive-strong">
                    {headcountError}
                  </p>
                ) : null}
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => remove(index)}
                disabled={disabled}
                aria-label={`Remove position ${index + 1}`}
              >
                <Trash2 aria-hidden />
              </Button>
            </li>
          );
        })}
      </ul>
      <div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => append({ position: "", headcount: "1" })}
          disabled={disabled || fields.length >= 40}
        >
          <Plus aria-hidden />
          Add position
        </Button>
      </div>
    </div>
  );
}

function ClosingRuleNotice({
  control,
}: {
  control: Control<BranchFormInput, unknown, BranchFormOutput>;
}) {
  const [hoursSet, hours, exempt, until] = useWatch({
    control,
    name: ["hoursSet", "hours", "closingRuleExempt", "closingRuleExemptUntil"],
  });
  const today = businessDateOf(new Date());
  const status = closingRuleStatus(
    {
      openingHours: hoursSet ? toOpeningHours(hours) : [],
      closingRuleExempt: exempt,
      closingRuleExemptUntil: /^\d{4}-\d{2}-\d{2}$/.test(until) ? until : null,
    },
    today,
  );
  const late = hoursSet
    ? hours
        .filter((row) => row.open && row.closes > SHOP_CLOSING_TIME)
        .map((row) => DAY_NAMES[row.day])
    : [];
  if (status === "breach") {
    return (
      <Alert
        tone="warning"
        title={`Open past 8 pm on ${late.join(", ")}`}
        className="md:col-span-2"
      >
        Shops must close by 8 pm (Labour Act 2006, s. 114) unless a gazette notification exempts
        them. Record the exemption here, or change the hours.
      </Alert>
    );
  }
  if (status === "exempt") {
    return (
      <Alert tone="info" title="Exempt from the 8 pm closing rule" className="md:col-span-2">
        {until
          ? `The exemption runs until ${formatDate(until)}.`
          : "The exemption has no end date."}
      </Alert>
    );
  }
  if (exempt && until && until < today) {
    return (
      <Alert tone="warning" title="The exemption has expired" className="md:col-span-2">
        It ended on {formatDate(until)}. The branch is held to the 8 pm rule again.
      </Alert>
    );
  }
  return null;
}

/** ORG-02, 10, 12, 15: create or edit one branch. */
export function BranchForm({ branch, canEdit }: { branch: BranchDto | null; canEdit: boolean }) {
  const router = useRouter();
  const [id] = useState(() => uuidv7());
  const create = useBranchMutation<Record<string, unknown>>("post", () => "/branches");
  const save = useBranchMutation<Record<string, unknown>>(
    "patch",
    () => `/branches/${branch?.id ?? ""}`,
  );
  const regions = useActiveRegions();
  const entities = useLegalEntities();
  const [formError, setFormError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const form = useForm<BranchFormInput, unknown, BranchFormOutput>({
    resolver: zodResolver(branchFormSchema),
    defaultValues: toFormValues(branch),
  });
  const { errors, isDirty } = form.formState;
  const pending = create.isPending || save.isPending;
  const hoursSet = useWatch({ control: form.control, name: "hoursSet" });
  const vatType = useWatch({ control: form.control, name: "vatRegistrationType" });
  const exempt = useWatch({ control: form.control, name: "closingRuleExempt" });
  const pinText = useWatch({ control: form.control, name: "location" });
  const pin = pinText.trim() ? (readPoint(pinText).point ?? null) : null;

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    setStale(false);
    const body = toBody(values);
    try {
      if (!branch) {
        const code = branchCodeSchema.safeParse(values.code);
        if (!code.success) {
          form.setError("code", {
            type: "validate",
            message: code.error.issues[0]?.message ?? "Use 2 to 4 letters or digits",
          });
          return;
        }
        const created = await create.mutateAsync({ id, code: code.data, ...body });
        toast.success(`Branch ${created.code} added`);
        router.push(`/settings/branches/${created.id}`);
        return;
      }
      const changes = changedValues(body, storedBody(branch));
      if (Object.keys(changes).length === 0) {
        form.reset(form.getValues());
        return;
      }
      await save.mutateAsync({ ...changes, ifUnmodifiedSince: branch.updatedAt });
      toast.success("Branch saved");
    } catch (error) {
      if (isStale(error)) setStale(true);
      setFormError(
        applyServerErrors(error, form.setError, FORM_FIELDS, { openingHours: "hoursSet" }),
      );
    }
  });

  const text = (
    name:
      "name" | "address" | "phone" | "email" | "bin" | "invoicePrefix" | "closingRuleExemptionRef",
    label: string,
    options: {
      hint?: string;
      required?: boolean;
      type?: string;
      inputMode?: "numeric" | "tel" | "email";
      className?: string;
    } = {},
  ) => (
    <Field
      id={`branch-${name}`}
      label={label}
      hint={options.hint}
      error={errors[name]?.message}
      required={options.required}
      className={options.className}
    >
      <Input
        {...describedBy(`branch-${name}`, errors[name]?.message)}
        {...form.register(name)}
        type={options.type ?? "text"}
        inputMode={options.inputMode}
        autoComplete="off"
      />
    </Field>
  );
  const select = (
    name: "regionId" | "format" | "sizeClass" | "vatRegistrationType" | "nearSensitiveSite",
    label: string,
    options: readonly { value: string; label: string }[],
    noneLabel: string,
    hint?: string,
  ) => (
    <Field id={`branch-${name}`} label={label} hint={hint} error={errors[name]?.message}>
      <Controller
        control={form.control}
        name={name}
        render={({ field }) => (
          <SelectControl
            id={`branch-${name}`}
            value={field.value}
            onChange={field.onChange}
            options={options}
            placeholder={noneLabel}
            noneLabel={noneLabel}
            invalid={Boolean(errors[name])}
            describedById={errors[name] ? `branch-${name}-error` : `branch-${name}-hint`}
            disabled={!canEdit}
          />
        )}
      />
    </Field>
  );
  const hourErrors = Object.fromEntries(
    (errors.hours ?? []).map?.((row, index) => [index, row?.closes?.message]) ?? [],
  );

  return (
    <FormLayout
      onSubmit={onSubmit}
      dirty={isDirty || !branch}
      pending={pending}
      submitLabel={branch ? "Save branch" : "Add branch"}
      onCancel={
        branch
          ? isDirty
            ? () => form.reset(toFormValues(branch))
            : undefined
          : () => router.push("/settings/branches")
      }
      error={
        <>
          {!canEdit ? <ViewOnlyNotice permission="branch.manage" /> : null}
          {stale ? (
            <Alert tone="warning" title="Someone else changed this branch while you were editing">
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
      <fieldset disabled={!canEdit} className="flex min-w-0 flex-col gap-6">
        <FormSection
          title="Branch"
          description="The code is printed on every document number of the branch and cannot change later."
        >
          <Field
            id="branch-code"
            label="Code"
            hint={branch ? "Fixed once the branch exists." : "2 to 4 letters or digits, e.g. B01"}
            error={errors.code?.message}
            required={!branch}
          >
            <Input
              {...describedBy("branch-code", errors.code?.message)}
              {...form.register("code")}
              readOnly={Boolean(branch)}
              autoComplete="off"
              className="font-mono uppercase"
              maxLength={4}
            />
          </Field>
          {text("name", "Name", { required: true })}
          <Field
            id="branch-address"
            label="Address"
            error={errors.address?.message}
            className="md:col-span-2"
          >
            <Textarea
              {...describedBy("branch-address", errors.address?.message)}
              {...form.register("address")}
              rows={2}
            />
          </Field>
          {text("phone", "Phone", { type: "tel", inputMode: "tel", hint: "e.g. 01712-345678" })}
          {text("email", "E-mail", { type: "email", inputMode: "email" })}
        </FormSection>
        <FormSection
          title="On the map"
          description="Where the branch is: riders and couriers see how far each order goes, and the storefront finds the nearest branch."
        >
          <Field
            id="branch-location"
            label="Map pin"
            hint="Latitude, longitude (copy it from Google Maps), or find the place below."
            error={errors.location?.message}
          >
            <Input
              {...describedBy("branch-location", errors.location?.message)}
              {...form.register("location")}
              inputMode="decimal"
              autoComplete="off"
              placeholder="24.8465, 89.3773"
              className="font-mono"
            />
          </Field>
          <div className="flex items-end">
            {pin ? (
              <a
                href={mapLink(pin)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 items-center gap-1 text-sm hover:underline"
              >
                See it on Google Maps
                <ExternalLink className="size-3.5" aria-label="opens Google Maps" />
              </a>
            ) : null}
          </div>
          <div className="md:col-span-2">
            <AddressSearch
              prefix="branch"
              label="Find the branch on the map"
              hint="Type the road or market, or stand in the shop and use your location."
              filled={(place) => `Pinned at ${place.text}.`}
              onPick={(place) =>
                form.setValue("location", pointText(place.location), {
                  shouldDirty: true,
                  shouldValidate: true,
                })
              }
            />
          </div>
        </FormSection>
        <FormSection
          title="Opening hours"
          description="Used by the POS, the storefront and the 8 pm closing check."
        >
          <Controller
            control={form.control}
            name="hoursSet"
            render={({ field }) => (
              <SwitchRow
                id="branch-hours-set"
                label="Set opening hours"
                description="Without hours, the storefront shows no times for this branch."
                checked={field.value}
                onCheckedChange={field.onChange}
                disabled={!canEdit}
                className="md:col-span-2"
              />
            )}
          />
          {hoursSet ? (
            <OpeningHoursEditor control={form.control} disabled={!canEdit} errors={hourErrors} />
          ) : null}
          <ClosingRuleNotice control={form.control} />
        </FormSection>
        <FormSection
          title="Profile"
          description="Groups the branch for prices, reports and access."
        >
          <Field
            id="branch-type"
            label="Kind of branch"
            hint="A warehouse keeps and ships stock: it has no counters, so no POS sales or shifts."
            error={errors.type?.message}
          >
            <Controller
              control={form.control}
              name="type"
              render={({ field }) => (
                <SelectControl
                  id="branch-type"
                  value={field.value}
                  onChange={field.onChange}
                  options={BRANCH_TYPES.map((value) => ({
                    value,
                    label: BRANCH_TYPE_LABELS[value],
                  }))}
                  placeholder="Kind of branch"
                />
              )}
            />
          </Field>
          <Field
            id="branch-legalEntityId"
            label="Legal entity"
            hint="The company it trades under: its BIN, VAT return and name on receipts. Fixed once the branch has sales or purchases."
            error={errors.legalEntityId?.message}
          >
            <Controller
              control={form.control}
              name="legalEntityId"
              render={({ field }) => {
                const main = (entities.data ?? []).find((entity) => entity.isDefault);
                return (
                  <SelectControl
                    id="branch-legalEntityId"
                    value={field.value}
                    onChange={field.onChange}
                    options={(entities.data ?? [])
                      .filter((entity) => entity.isActive || entity.id === branch?.legalEntity?.id)
                      .map((entity) => ({
                        value: entity.id,
                        label: `${entity.code} · ${entity.name}${entity.isDefault ? " (main)" : ""}`,
                      }))}
                    placeholder={
                      entities.isPending ? "Loading…" : `${main?.name ?? "The main entity"} (main)`
                    }
                    noneLabel={branch ? undefined : `${main?.name ?? "The main entity"} (main)`}
                    invalid={Boolean(errors.legalEntityId)}
                    describedById={
                      errors.legalEntityId
                        ? "branch-legalEntityId-error"
                        : "branch-legalEntityId-hint"
                    }
                    disabled={!canEdit}
                  />
                );
              }}
            />
          </Field>
          {select(
            "regionId",
            "Region",
            (regions.data ?? []).map((region) => ({
              value: region.id,
              label: regionLabel(region),
            })),
            "No region",
          )}
          {select(
            "format",
            "Format",
            BRANCH_FORMATS.map((value) => ({ value, label: BRANCH_FORMAT_LABELS[value] })),
            "Not set",
          )}
          {select(
            "sizeClass",
            "Size class",
            BRANCH_SIZE_CLASSES.map((value) => ({ value, label: BRANCH_SIZE_CLASS_LABELS[value] })),
            "Not set",
          )}
          <Field
            id="branch-area"
            label="Selling area (sq ft)"
            error={errors.sellingAreaSqft?.message}
          >
            <Input
              {...describedBy("branch-area", errors.sellingAreaSqft?.message)}
              {...form.register("sellingAreaSqft")}
              inputMode="numeric"
              className="tabular-nums"
            />
          </Field>
          <Field
            id="branch-counters"
            label="Checkout counters"
            hint="Counters the floor is laid out for. Register each device under Terminals."
            error={errors.counterCount?.message}
          >
            <Input
              {...describedBy("branch-counters", errors.counterCount?.message)}
              {...form.register("counterCount")}
              inputMode="numeric"
              className="tabular-nums"
            />
          </Field>
          <Controller
            control={form.control}
            name="hasFreshSection"
            render={({ field }) => (
              <SwitchRow
                id="branch-fresh"
                label="Fresh section"
                description="Fish, meat, vegetables or bakery sold by weight."
                checked={field.value}
                onCheckedChange={field.onChange}
                disabled={!canEdit}
              />
            )}
          />
          <StaffingTemplateEditor
            control={form.control}
            register={form.register}
            errors={errors.staffingTemplate as never}
            disabled={!canEdit}
          />
          {select(
            "nearSensitiveSite",
            "Near a school, hospital or playground",
            SENSITIVE_SITES.map((value) => ({ value, label: SENSITIVE_SITE_LABELS[value] })),
            "No",
            "Tobacco is not sold at a branch near one (CAT-21); the POS refuses it.",
          )}
        </FormSection>
        <FormSection
          title="VAT registration"
          description="Printed on the branch's Mushak-6.3 invoices."
        >
          {select(
            "vatRegistrationType",
            "Registration",
            VAT_REGISTRATION_TYPES.map((value) => ({
              value,
              label: VAT_REGISTRATION_TYPE_LABELS[value],
            })),
            "Same as the business",
          )}
          {text("bin", "Branch BIN", {
            inputMode: "numeric",
            hint:
              vatType === "unit"
                ? "Required for its own registration: 9 or 13 digits"
                : "Only if the branch has its own BIN",
          })}
          <Field
            id="branch-vat-address"
            label="Registered address"
            hint="As on the VAT registration, if different from the branch address."
            error={errors.vatRegisteredAddress?.message}
            className="md:col-span-2"
          >
            <Textarea
              {...describedBy("branch-vat-address", errors.vatRegisteredAddress?.message)}
              {...form.register("vatRegisteredAddress")}
              rows={2}
            />
          </Field>
          {text("invoicePrefix", "Invoice prefix", {
            hint: "Up to 6 letters or digits. Changing it re-prefixes the counters' invoice series; issued numbers keep theirs.",
          })}
        </FormSection>
        <FormSection
          title="8 pm closing rule"
          description="Record a government exemption if the branch may stay open later."
        >
          <Controller
            control={form.control}
            name="closingRuleExempt"
            render={({ field }) => (
              <SwitchRow
                id="branch-exempt"
                label="Exempt by gazette notification"
                checked={field.value}
                onCheckedChange={field.onChange}
                disabled={!canEdit}
                className="md:col-span-2"
              />
            )}
          />
          {exempt ? (
            <>
              {text("closingRuleExemptionRef", "Gazette notification", {
                required: true,
                hint: "Number and date of the notification",
              })}
              <Field
                id="branch-exempt-until"
                label="Exempt until"
                hint="Leave empty if it has no end date."
                error={errors.closingRuleExemptUntil?.message}
              >
                <Input
                  {...describedBy("branch-exempt-until", errors.closingRuleExemptUntil?.message)}
                  {...form.register("closingRuleExemptUntil")}
                  type="date"
                />
              </Field>
            </>
          ) : null}
        </FormSection>
      </fieldset>
    </FormLayout>
  );
}
