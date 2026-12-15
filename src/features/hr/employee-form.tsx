"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  bdPhoneSchema,
  businessDateOf,
  businessDateSchema,
  EMPLOYEE_GENDERS,
  emailSchema,
  nidSchema,
  SALARY_PAYMENT_METHODS,
  textSchema,
  tinSchema,
  uuidv7,
  type EmployeeDto,
  type UserListItemDto,
} from "@supershop/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { EntityPicker } from "@/components/entity-picker";
import { applyServerErrors, describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { isStale } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { blankToNull, changedValues } from "@/features/settings/form-values";
import { api, ApiError } from "@/lib/api";
import { formatPhone } from "@/lib/format";
import {
  EMPLOYEE_STATUS_LABELS,
  GENDER_LABELS,
  PAID_BY_LABELS,
  useDepartments,
  useDesignations,
  useHrMutation,
} from "./api";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

const codeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9-]{2,16}$/, { error: "2–16 letters, digits or -" });

const formSchema = z
  .object({
    code: blankToNull(codeSchema),
    name: textSchema(120),
    gender: z.string(),
    dateOfBirth: blankToNull(businessDateSchema),
    phone: blankToNull(bdPhoneSchema),
    email: blankToNull(emailSchema),
    nidNo: blankToNull(nidSchema),
    address: blankToNull(textSchema(300)),
    emergencyName: blankToNull(textSchema(120)),
    emergencyPhone: blankToNull(bdPhoneSchema),
    emergencyRelation: blankToNull(textSchema(40)),
    branchId: z.string().min(1, { error: "Choose the branch" }),
    departmentId: z.string(),
    designationId: z.string(),
    joinedOn: businessDateSchema,
    status: z.enum(["active", "on_leave", "suspended", "separated"]),
    paymentMethod: z.enum(SALARY_PAYMENT_METHODS),
    bankName: blankToNull(textSchema(80)),
    bankAccountNo: blankToNull(z.string().regex(/^[0-9-]{6,30}$/, { error: "Digits and - only" })),
    mfsProvider: blankToNull(textSchema(40)),
    mfsNumber: blankToNull(bdPhoneSchema),
    tin: blankToNull(tinSchema),
  })
  .superRefine((values, ctx) => {
    const contact = [values.emergencyName, values.emergencyPhone, values.emergencyRelation];
    if (contact.some((value) => value !== null) && contact.some((value) => value === null)) {
      const path =
        values.emergencyName === null
          ? "emergencyName"
          : values.emergencyPhone === null
            ? "emergencyPhone"
            : "emergencyRelation";
      ctx.addIssue({ code: "custom", path: [path], message: "Give the name, phone and relation" });
    }
    if (values.paymentMethod === "bank") {
      if (!values.bankName)
        ctx.addIssue({ code: "custom", path: ["bankName"], message: "Which bank" });
      if (!values.bankAccountNo)
        ctx.addIssue({ code: "custom", path: ["bankAccountNo"], message: "The account number" });
    }
    if (values.paymentMethod === "mfs") {
      if (!values.mfsProvider)
        ctx.addIssue({ code: "custom", path: ["mfsProvider"], message: "Which wallet" });
      if (!values.mfsNumber)
        ctx.addIssue({ code: "custom", path: ["mfsNumber"], message: "The wallet number" });
    }
  });
type FormInput = z.input<typeof formSchema>;
type FormOutput = z.output<typeof formSchema>;

const FIELDS = [
  "code",
  "name",
  "gender",
  "dateOfBirth",
  "phone",
  "email",
  "nidNo",
  "address",
  "branchId",
  "departmentId",
  "designationId",
  "joinedOn",
  "status",
  "paymentMethod",
  "bankName",
  "bankAccountNo",
  "mfsProvider",
  "mfsNumber",
  "tin",
] as const;

function defaults(employee: EmployeeDto | null, branchId: string): FormInput {
  return {
    code: employee?.code ?? "",
    name: employee?.name ?? "",
    gender: employee?.gender ?? "",
    dateOfBirth: employee?.dateOfBirth ?? "",
    phone: employee?.phone ? formatPhone(employee.phone) : "",
    email: employee?.email ?? "",
    nidNo: employee?.nidNo ?? "",
    address: employee?.address ?? "",
    emergencyName: employee?.emergencyContact?.name ?? "",
    emergencyPhone: employee?.emergencyContact ? formatPhone(employee.emergencyContact.phone) : "",
    emergencyRelation: employee?.emergencyContact?.relation ?? "",
    branchId: employee?.branch.id ?? branchId,
    departmentId: employee?.department?.id ?? "",
    designationId: employee?.designation?.id ?? "",
    joinedOn: employee?.joinedOn ?? businessDateOf(new Date()),
    status: employee?.status ?? "active",
    paymentMethod: employee?.paymentMethod ?? "cash",
    bankName: employee?.bankName ?? "",
    bankAccountNo: employee?.bankAccountNo ?? "",
    mfsProvider: employee?.mfsProvider ?? "",
    mfsNumber: employee?.mfsNumber ? formatPhone(employee.mfsNumber) : "",
    tin: employee?.tin ?? "",
  };
}

const searchUsers = async (q: string) =>
  (
    await api.list<UserListItemDto>("/users", {
      query: { q, status: "active", pageSize: 20, sort: "name" },
    })
  ).data;

/** HRM-01: the employee master — personal details, where they work, how they are paid. */
export function EmployeeForm({ employee }: { employee?: EmployeeDto }) {
  const router = useRouter();
  const { me, activeBranch, can } = useSession();
  const mutation = useHrMutation<EmployeeDto>();
  const current = employee ?? null;
  const [id] = useState(uuidv7);
  const [saved, setSaved] = useState(false);
  const [user, setUser] = useState<{ id: string; name: string } | null>(current?.user ?? null);
  const [formError, setFormError] = useState<{ message: string; requestId: string | null } | null>(
    null,
  );
  const departments = useDepartments();
  const designations = useDesignations();
  const form = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(formSchema),
    defaultValues: defaults(current, activeBranch?.id ?? me.branches[0]?.id ?? ""),
  });
  const { errors, isDirty } = form.formState;
  const method = useWatch({ control: form.control, name: "paymentMethod" });
  const userChanged = (user?.id ?? null) !== (current?.user?.id ?? null);
  const separated = current?.status === "separated";

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    const {
      code,
      emergencyName,
      emergencyPhone,
      emergencyRelation,
      gender,
      departmentId,
      designationId,
      joinedOn,
      status,
      paymentMethod,
      bankName,
      bankAccountNo,
      mfsProvider,
      mfsNumber,
      ...rest
    } = values;
    const master = {
      ...rest,
      gender: gender === "" ? null : (gender as (typeof EMPLOYEE_GENDERS)[number]),
      emergencyContact:
        emergencyName && emergencyPhone && emergencyRelation
          ? { name: emergencyName, phone: emergencyPhone, relation: emergencyRelation }
          : null,
      departmentId: departmentId || null,
      designationId: designationId || null,
      userId: user?.id ?? null,
      paymentMethod,
      // Only what the chosen method needs is kept.
      bankName: paymentMethod === "bank" ? bankName : null,
      bankAccountNo: paymentMethod === "bank" ? bankAccountNo : null,
      mfsProvider: paymentMethod === "mfs" ? mfsProvider : null,
      mfsNumber: paymentMethod === "mfs" ? mfsNumber : null,
    };
    try {
      if (current) {
        const previous = {
          ...current,
          departmentId: current.department?.id ?? null,
          designationId: current.designation?.id ?? null,
          branchId: current.branch.id,
          userId: current.user?.id ?? null,
          emergencyContact: current.emergencyContact,
        };
        const changes = {
          ...changedValues(master, previous),
          ...(status !== current.status && status !== "separated" ? { status } : {}),
        };
        if (Object.keys(changes).length > 0)
          await mutation.mutateAsync({
            method: "patch",
            path: `/employees/${current.id}`,
            body: { ...changes, ifUnmodifiedSince: current.updatedAt },
          });
        setSaved(true);
        toast.success(`${values.name} saved`);
        router.push(`/hr/employees/${current.id}`);
      } else {
        const created = await mutation.mutateAsync({
          method: "post",
          path: "/employees",
          body: { id, ...master, joinedOn, ...(code ? { code } : {}) },
        });
        setSaved(true);
        toast.success(`${created.code} · ${created.name} added`);
        router.push(`/hr/employees/${created.id}`);
      }
    } catch (error) {
      const message = isStale(error)
        ? "Someone else changed this employee. Reload the page to see the latest details."
        : applyServerErrors(error, form.setError, FIELDS);
      if (message)
        setFormError({ message, requestId: error instanceof ApiError ? error.requestId : null });
    }
  });

  const text = (
    name: (typeof FIELDS)[number] | "emergencyName" | "emergencyPhone" | "emergencyRelation",
    label: string,
    options: {
      required?: boolean;
      hint?: string;
      type?: string;
      inputMode?: "tel" | "numeric" | "email";
      maxLength?: number;
      wide?: boolean;
      mono?: boolean;
      disabled?: boolean;
    } = {},
  ) => {
    const fieldId = `employee-${name}`;
    const message = errors[name]?.message;
    return (
      <Field
        id={fieldId}
        label={label}
        required={options.required}
        hint={options.hint}
        error={message}
        className={options.wide ? "md:col-span-2" : undefined}
      >
        <Input
          {...describedBy(fieldId, message)}
          {...form.register(name)}
          type={options.type ?? "text"}
          inputMode={options.inputMode}
          maxLength={options.maxLength}
          autoComplete="off"
          className={options.mono ? "font-mono" : undefined}
          disabled={options.disabled}
        />
      </Field>
    );
  };

  const select = (
    name: "gender" | "branchId" | "departmentId" | "designationId" | "status" | "paymentMethod",
    label: string,
    options: readonly { value: string; label: string }[],
    extra: {
      required?: boolean;
      noneLabel?: string;
      placeholder: string;
      disabled?: boolean;
      hint?: string;
      /** 05 §6a: a "+" beside the select that adds the record and chooses it. */
      quickCreate?: "department" | "designation";
    },
  ) => (
    <Field
      id={`employee-${name}`}
      label={label}
      required={extra.required}
      hint={extra.hint}
      error={errors[name]?.message}
    >
      <Controller
        control={form.control}
        name={name}
        render={({ field }) => {
          const control = (
            <SelectControl
              id={`employee-${name}`}
              value={field.value}
              onChange={field.onChange}
              placeholder={extra.placeholder}
              noneLabel={extra.noneLabel}
              disabled={extra.disabled}
              invalid={Boolean(errors[name])}
              options={options}
            />
          );
          return extra.quickCreate && !extra.disabled ? (
            <WithQuickCreate
              entity={extra.quickCreate}
              onCreated={(created) => field.onChange(created.id)}
            >
              {control}
            </WithQuickCreate>
          ) : (
            control
          );
        }}
      />
    </Field>
  );

  return (
    <FormLayout
      onSubmit={onSubmit}
      dirty={(isDirty || userChanged) && !saved}
      pending={mutation.isPending}
      submitLabel={current ? "Save employee" : "Add employee"}
      onCancel={() => router.push(current ? `/hr/employees/${current.id}` : "/hr/employees")}
      error={
        <FormError message={formError?.message ?? null} requestId={formError?.requestId ?? null} />
      }
    >
      <FormSection title="Person" description="As on the national ID card.">
        {text("name", "Full name", { required: true, maxLength: 120, wide: true })}
        {text("code", "Employee code", {
          hint: current
            ? "Cannot change."
            : "Leave empty for the next code (E00012), or 2–16 letters, digits or -.",
          maxLength: 16,
          mono: true,
          disabled: current !== null,
        })}
        {select(
          "gender",
          "Gender",
          EMPLOYEE_GENDERS.map((value) => ({ value, label: GENDER_LABELS[value] })),
          { placeholder: "Not recorded", noneLabel: "Not recorded" },
        )}
        {text("dateOfBirth", "Date of birth", { type: "date" })}
        {text("nidNo", "National ID", {
          hint: "10, 13 or 17 digits",
          inputMode: "numeric",
          maxLength: 20,
          mono: true,
        })}
        {text("tin", "TIN", {
          hint: "12 digits, for tax on salary",
          inputMode: "numeric",
          mono: true,
        })}
      </FormSection>

      <FormSection title="Contact">
        {text("phone", "Mobile", { hint: "e.g. 01712-345678", type: "tel", inputMode: "tel" })}
        {text("email", "E-mail", { type: "email", inputMode: "email" })}
        <Field
          id="employee-address"
          label="Address"
          error={errors.address?.message}
          className="md:col-span-2"
        >
          <Textarea
            {...describedBy("employee-address", errors.address?.message)}
            {...form.register("address")}
            maxLength={300}
          />
        </Field>
      </FormSection>

      <FormSection
        title="Emergency contact"
        description="Someone to call if something happens at work."
      >
        {text("emergencyName", "Name", { maxLength: 120 })}
        {text("emergencyRelation", "Relation", { maxLength: 40, hint: "e.g. Father, Spouse" })}
        {text("emergencyPhone", "Mobile", { type: "tel", inputMode: "tel" })}
      </FormSection>

      <FormSection title="Work">
        {select(
          "branchId",
          "Branch",
          me.branches.map((branch) => ({
            value: branch.id,
            label: `${branch.code} · ${branch.name}`,
          })),
          { required: true, placeholder: "Choose the branch" },
        )}
        {select(
          "departmentId",
          "Department",
          (departments.data ?? []).map((row) => ({ value: row.id, label: row.name })),
          {
            placeholder: departments.isPending ? "Loading…" : "None",
            noneLabel: "None",
            quickCreate: "department",
          },
        )}
        {select(
          "designationId",
          "Designation",
          (designations.data ?? []).map((row) => ({
            value: row.id,
            label: row.grade ? `${row.name} (${row.grade})` : row.name,
          })),
          {
            placeholder: designations.isPending ? "Loading…" : "None",
            noneLabel: "None",
            quickCreate: "designation",
          },
        )}
        {text("joinedOn", "Joined on", {
          type: "date",
          required: true,
          disabled: current !== null,
          hint: current ? "Cannot change." : undefined,
        })}
        {current
          ? select(
              "status",
              "Status",
              (separated
                ? (["separated"] as const)
                : (["active", "on_leave", "suspended"] as const)
              ).map((value) => ({ value, label: EMPLOYEE_STATUS_LABELS[value] })),
              {
                placeholder: "Status",
                disabled: separated,
                hint: separated
                  ? "Left the business: settled by the final settlement."
                  : "Leaving is recorded by the final settlement.",
              },
            )
          : null}
        <Field
          id="employee-user"
          label="Staff account"
          hint={
            can("user.view")
              ? "The sign-in this person clocks in and uses self-service with."
              : "Needs permission to see staff accounts."
          }
        >
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <EntityPicker<UserListItemDto>
                id="employee-user"
                value={null}
                onChange={(value) => setUser(value ? { id: value.id, name: value.name } : null)}
                search={searchUsers}
                getKey={(value) => value.id}
                renderOption={(value) => (
                  <span className="flex flex-col">
                    <span>{value.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {value.username ?? (value.phone ? formatPhone(value.phone) : "")}
                    </span>
                  </span>
                )}
                renderValue={(value) => value.name}
                placeholder={user?.name ?? "Not linked"}
                queryKey={["users", "picker"]}
                disabled={!can("user.view")}
              />
            </div>
            {user ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => setUser(null)}>
                Unlink
              </Button>
            ) : null}
          </div>
        </Field>
      </FormSection>

      <FormSection title="Salary paid by" description="Where the monthly salary goes (HRM-08).">
        {select(
          "paymentMethod",
          "Paid by",
          SALARY_PAYMENT_METHODS.map((value) => ({ value, label: PAID_BY_LABELS[value] })),
          { placeholder: "Paid by" },
        )}
        {method === "bank" ? (
          <>
            {text("bankName", "Bank", {
              required: true,
              maxLength: 80,
              hint: "e.g. Sonali Bank, Rajshahi",
            })}
            {text("bankAccountNo", "Account number", {
              required: true,
              inputMode: "numeric",
              maxLength: 30,
              mono: true,
            })}
          </>
        ) : null}
        {method === "mfs" ? (
          <>
            {text("mfsProvider", "Wallet", { required: true, maxLength: 40, hint: "e.g. bKash" })}
            {text("mfsNumber", "Wallet number", { required: true, type: "tel", inputMode: "tel" })}
          </>
        ) : null}
      </FormSection>
    </FormLayout>
  );
}
