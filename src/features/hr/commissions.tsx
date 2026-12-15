"use client";

import dynamic from "next/dynamic";
import {
  businessDateOf,
  COMMISSION_BASES,
  COMMISSION_BASIS_LABELS,
  COMMISSION_METHOD_LABELS,
  COMMISSION_METHODS,
  formatTakaPlain,
  paisa,
  uuidv7,
  type CommissionCalculateResultDto,
  type CommissionEarningDto,
  type CommissionSchemeDto,
  type EmployeeDto,
  type EmployeeListItemDto,
  type Paisa,
} from "@supershop/shared";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Calculator, Coins, Percent, Plus, Power, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useSession } from "@/features/auth/session";
import { useAllCategories } from "@/features/catalog/api";
import { categoryOptions } from "@/features/catalog/category-tree";
import { useAllBranches } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  amountText,
  EMPTY_TIER,
  emptyScheme,
  hasProblems,
  MAX_TIERS,
  monthOf,
  previewPay,
  schemeBody,
  schemeChanges,
  schemeForm,
  schemeProblems,
  tierLines,
  withBasis,
  type SchemeForm,
  type SchemeProblems,
  type TierForm,
} from "./commission-model";

// Code-split (05 §11): the many-choice picker belongs to the scheme form, not the lists.
const MultiPick = dynamic(async () => (await import("@/features/analytics/multi-pick")).MultiPick);

/** HRM-09: commission and incentive schemes, and what each person earned from them a month. */

export const COMMISSIONS = "/hr/commissions";

const commissionKeys = {
  all: ["hr", "commissions"] as const,
  schemes: (query: object) => ["hr", "commissions", "schemes", query] as const,
  scheme: (id: string) => ["hr", "commissions", "scheme", id] as const,
  earnings: (query: object) => ["hr", "commissions", "earnings", query] as const,
};

const SEARCH_PAGE_SIZE = 20;
/** The API's largest page: enough for every scheme a business keeps. */
const EVERY_SCHEME = 100;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Not saved. Try again.";
}

function useCommissionMutation() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: commissionKeys.all });
  return {
    create: useMutation({
      mutationFn: (body: object) => api.post<CommissionSchemeDto>("/commissions/schemes", body),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, body }: { id: string; body: object }) =>
        api.patch<CommissionSchemeDto>(`/commissions/schemes/${encodeURIComponent(id)}`, body),
      onSuccess: refresh,
    }),
    calculate: useMutation({
      mutationFn: (body: { period: string; schemeId: string | null }) =>
        api.post<CommissionCalculateResultDto>("/commissions/calculate", body),
      onSuccess: refresh,
    }),
  };
}

function validText(scheme: Pick<CommissionSchemeDto, "validFrom" | "validTo">): string {
  return scheme.validTo === null
    ? `From ${formatDate(scheme.validFrom)}`
    : `${formatDate(scheme.validFrom)} – ${formatDate(scheme.validTo)}`;
}

// Schemes list ------------------------------------------------------------------------------------

const schemeColumns: ColumnDef<CommissionSchemeDto>[] = [
  {
    id: "name",
    header: "Scheme",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span className="font-medium">{row.original.name}</span>
        <span className="text-xs text-muted-foreground">
          {COMMISSION_BASIS_LABELS[row.original.rule.basis]}
        </span>
      </span>
    ),
    meta: { label: "Scheme", sortField: "name", csv: (row) => row.name },
  },
  {
    id: "tiers",
    header: "Pays",
    cell: ({ row }) => (
      <span className="flex flex-col text-sm">
        {tierLines(row.original.rule).map((line) => (
          <span key={line}>{line}</span>
        ))}
      </span>
    ),
    meta: { label: "Pays", csv: (row) => tierLines(row.rule).join("; ") },
  },
  {
    id: "valid",
    header: "Valid",
    cell: ({ row }) => validText(row.original),
    meta: {
      label: "Valid",
      sortField: "validFrom",
      lowPriority: true,
      csv: (row) => validText(row),
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.isActive ? "active" : "inactive"} />,
    meta: { label: "Status", csv: (row) => (row.isActive ? "Active" : "Inactive") },
  },
];

export function CommissionSchemes() {
  const router = useRouter();
  const { can } = useSession();
  const screen = useListScreen<CommissionSchemeDto>({
    screen: "hr.commission-schemes",
    path: "/commissions/schemes",
    queryKey: (query) => commissionKeys.schemes(query),
    sort: "name",
    filters: { active: "active" },
  });
  const { state, update } = screen;
  const add = can("commission.manage") ? (
    <Button asChild>
      <Link href={`${COMMISSIONS}/new`}>
        <Plus aria-hidden />
        New scheme
      </Link>
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Commission schemes"
        description="What staff earn on their net sales, gross margin or quantity sold each month, in tiers. Earnings are worked out per month and paid on the payslip."
        primaryAction={add}
        actions={[
          {
            label: "Earnings",
            icon: Coins,
            onSelect: () => router.push(`${COMMISSIONS}/earnings`),
          },
        ]}
      />
      <DataTable
        {...screen.tableProps}
        columns={schemeColumns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(`${COMMISSIONS}/${row.id}`)}
        caption="Commission schemes"
        exportName="commission-schemes"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "active",
                label: "Status",
                value: state.filters.active ?? "active",
                options: [
                  { value: "active", label: "Active" },
                  { value: "inactive", label: "Inactive" },
                  { value: "all", label: "Any status" },
                ],
                onChange: (active) => update({ active }),
              },
            ]}
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search schemes",
            }}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(row) => (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{row.name}</span>
              <StatusBadge status={row.isActive ? "active" : "inactive"} />
            </div>
            <span className="text-sm text-muted-foreground">
              {COMMISSION_BASIS_LABELS[row.rule.basis]} · {validText(row)}
            </span>
            <span className="text-sm">{tierLines(row.rule).join(" · ")}</span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Percent}
            title={screen.filtered ? "No schemes match" : "No commission schemes yet"}
            description={
              screen.filtered
                ? "Try other filters."
                : "Set a scheme such as 2 % of net sales, rising to 3 % above ৳50,000 a month."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
    </>
  );
}

// The form ----------------------------------------------------------------------------------------

const searchEmployees = async (q: string) =>
  (
    await api.list<EmployeeListItemDto>("/employees", {
      query: { q, status: "current", pageSize: SEARCH_PAGE_SIZE, sort: "name" },
    })
  ).data;

/** Where a tier starts: fixed at nothing for the first, then taka or units. */
function TierStart({
  id,
  index,
  quantity,
  tier,
  onChange,
}: {
  id: string;
  index: number;
  quantity: boolean;
  tier: TierForm;
  onChange: (tier: TierForm) => void;
}) {
  if (index === 0) return <Input id={id} value={quantity ? "0" : "৳0.00"} disabled readOnly />;
  if (quantity)
    return (
      <Input
        id={id}
        inputMode="decimal"
        value={tier.fromQty}
        onChange={(event) => onChange({ ...tier, fromQty: event.target.value })}
      />
    );
  return (
    <MoneyInput
      id={id}
      value={tier.fromPaisa}
      onChange={(fromPaisa) => onChange({ ...tier, fromPaisa })}
    />
  );
}

function TierRow({
  index,
  form,
  tier,
  problems,
  onChange,
  onRemove,
}: {
  index: number;
  form: SchemeForm;
  tier: TierForm;
  problems: SchemeProblems | null;
  onChange: (tier: TierForm) => void;
  onRemove: (() => void) | null;
}) {
  const quantity = form.basis === "quantity";
  const fromId = `tier-${index}-from`;
  const rateId = `tier-${index}-rate`;
  return (
    <li className="grid grid-cols-1 items-start gap-3 rounded-lg border p-3 sm:grid-cols-[1fr_1fr_auto]">
      <Field
        id={fromId}
        label={`Tier ${index + 1} from (${quantity ? "units" : "taka"})`}
        error={problems?.tierFrom[index]}
      >
        <TierStart id={fromId} index={index} quantity={quantity} tier={tier} onChange={onChange} />
      </Field>
      <Field
        id={rateId}
        label={quantity ? "Pay per unit (taka)" : "Rate (%)"}
        required
        error={problems?.tierRate[index]}
      >
        {quantity ? (
          <MoneyInput
            id={rateId}
            value={tier.ratePaisa}
            onChange={(ratePaisa) => onChange({ ...tier, ratePaisa })}
          />
        ) : (
          <Input
            id={rateId}
            inputMode="decimal"
            value={tier.ratePercent}
            onChange={(event) => onChange({ ...tier, ratePercent: event.target.value })}
          />
        )}
      </Field>
      <div className="flex sm:pt-6">
        {onRemove ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Remove tier ${index + 1}`}
            onClick={onRemove}
          >
            <Trash2 aria-hidden />
          </Button>
        ) : null}
      </div>
    </li>
  );
}

function EmployeeScope({
  form,
  onChange,
}: {
  form: SchemeForm;
  onChange: (form: SchemeForm) => void;
}) {
  const [picked, setPicked] = useState<EmployeeListItemDto | null>(null);
  return (
    <Field
      id="scheme-employees"
      label="Staff"
      hint="Leave empty for everyone who sells. Add people to limit the scheme to them."
    >
      <div className="flex flex-col gap-2">
        <EntityPicker<EmployeeListItemDto>
          id="scheme-employees"
          value={picked}
          onChange={(value) => {
            setPicked(null);
            if (value && !form.employees.some((employee) => employee.id === value.id))
              onChange({
                ...form,
                employees: [...form.employees, { id: value.id, name: value.name }],
              });
          }}
          search={searchEmployees}
          getKey={(value) => value.id}
          renderOption={(value) => (
            <span className="flex min-w-0 flex-col">
              <span className="truncate">{value.name}</span>
              <span className="font-mono text-xs text-muted-foreground">
                {value.code} · {value.branch.name}
              </span>
            </span>
          )}
          renderValue={(value) => value.name}
          placeholder="Add a person"
          queryKey={["hr", "employees", "search"]}
        />
        {form.employees.length > 0 ? (
          <ul className="flex flex-wrap gap-2" aria-label="Staff in the scheme">
            {form.employees.map((employee) => (
              <li key={employee.id}>
                <Badge tone="neutral" className="gap-1 pr-1">
                  {employee.name}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-5"
                    aria-label={`Remove ${employee.name}`}
                    onClick={() =>
                      onChange({
                        ...form,
                        employees: form.employees.filter((one) => one.id !== employee.id),
                      })
                    }
                  >
                    <X aria-hidden />
                  </Button>
                </Badge>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Field>
  );
}

function SchemeFields({
  form,
  onChange,
  problems,
  saved,
}: {
  form: SchemeForm;
  onChange: (form: SchemeForm) => void;
  problems: SchemeProblems | null;
  saved: boolean;
}) {
  const branches = useAllBranches("active");
  const categories = useAllCategories();
  const quantity = form.basis === "quantity";
  const setTier = (index: number, tier: TierForm) =>
    onChange({ ...form, tiers: form.tiers.map((one, at) => (at === index ? tier : one)) });
  return (
    <>
      <FormSection title="Scheme">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:col-span-2">
          <Field id="scheme-name" label="Name" required error={problems?.name}>
            <Input
              id="scheme-name"
              value={form.name}
              maxLength={120}
              onChange={(event) => onChange({ ...form, name: event.target.value })}
            />
          </Field>
          <Field id="scheme-basis" label="Paid on" required>
            <SelectControl
              id="scheme-basis"
              value={form.basis}
              onChange={(next) =>
                onChange(
                  withBasis(form, COMMISSION_BASES.find((basis) => basis === next) ?? form.basis),
                )
              }
              placeholder="Choose what it pays on"
              options={COMMISSION_BASES.map((basis) => ({
                value: basis,
                label: COMMISSION_BASIS_LABELS[basis],
              }))}
            />
          </Field>
          <Field
            id="scheme-from"
            label="Valid from"
            required
            hint={saved ? "Fixed once saved." : undefined}
          >
            <Input
              id="scheme-from"
              type="date"
              value={form.validFrom}
              disabled={saved}
              onChange={(event) => onChange({ ...form, validFrom: event.target.value })}
            />
          </Field>
          <Field
            id="scheme-to"
            label="Valid to"
            hint="Leave empty to keep it running."
            error={problems?.validTo}
          >
            <Input
              id="scheme-to"
              type="date"
              value={form.validTo}
              onChange={(event) => onChange({ ...form, validTo: event.target.value })}
            />
          </Field>
        </div>
      </FormSection>
      <FormSection title="Tiers">
        <div className="flex flex-col gap-4 md:col-span-2">
          <Field id="scheme-method" label="How tiers apply" required>
            <SelectControl
              id="scheme-method"
              value={form.method}
              onChange={(next) =>
                onChange({
                  ...form,
                  method: COMMISSION_METHODS.find((method) => method === next) ?? form.method,
                })
              }
              placeholder="Choose how tiers apply"
              options={COMMISSION_METHODS.map((method) => ({
                value: method,
                label: COMMISSION_METHOD_LABELS[method],
              }))}
            />
          </Field>
          <ol className="flex flex-col gap-2" aria-label="Tiers">
            {form.tiers.map((tier, index) => (
              <TierRow
                key={index}
                index={index}
                form={form}
                tier={tier}
                problems={problems}
                onChange={(next) => setTier(index, next)}
                onRemove={
                  index === 0
                    ? null
                    : () => onChange({ ...form, tiers: form.tiers.filter((_, at) => at !== index) })
                }
              />
            ))}
          </ol>
          <div>
            <Button
              type="button"
              variant="outline"
              disabled={form.tiers.length >= MAX_TIERS}
              onClick={() => onChange({ ...form, tiers: [...form.tiers, EMPTY_TIER] })}
            >
              <Plus aria-hidden />
              Add a tier
            </Button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field
              id="scheme-minimum"
              label={quantity ? "Nothing below (units)" : "Nothing below (taka)"}
              hint="A month below this earns nothing. Leave empty for no minimum."
              error={problems?.minimum}
            >
              {quantity ? (
                <Input
                  id="scheme-minimum"
                  inputMode="decimal"
                  value={form.minimumQty}
                  onChange={(event) => onChange({ ...form, minimumQty: event.target.value })}
                />
              ) : (
                <MoneyInput
                  id="scheme-minimum"
                  value={form.minimumPaisa}
                  onChange={(minimumPaisa) => onChange({ ...form, minimumPaisa })}
                />
              )}
            </Field>
            <Field
              id="scheme-cap"
              label="Most a person earns a month"
              hint="Leave empty for no cap."
            >
              <MoneyInput
                id="scheme-cap"
                value={form.capPaisa}
                onChange={(capPaisa) => onChange({ ...form, capPaisa })}
              />
            </Field>
          </div>
        </div>
      </FormSection>
      <FormSection title="Who and what it covers">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:col-span-2">
          <Field id="scheme-branches" label="Branches">
            <MultiPick
              id="scheme-branches"
              label="Branches"
              noun={{ one: "branch", many: "branches" }}
              loading={branches.isPending}
              options={(branches.data ?? []).map((branch) => ({
                value: branch.id,
                label: branch.name,
                hint: branch.code,
              }))}
              value={form.branchIds}
              onChange={(branchIds) => onChange({ ...form, branchIds })}
            />
          </Field>
          <Field id="scheme-categories" label="Categories">
            <MultiPick
              id="scheme-categories"
              label="Categories"
              noun={{ one: "category", many: "categories" }}
              loading={categories.isPending}
              options={categoryOptions(categories.data ?? [])}
              value={form.categoryIds}
              onChange={(categoryIds) => onChange({ ...form, categoryIds })}
            />
          </Field>
        </div>
        <EmployeeScope form={form} onChange={onChange} />
        <SwitchRow
          id="scheme-active"
          label="Active"
          description="Inactive schemes are left out when earnings are worked out."
          checked={form.isActive}
          onCheckedChange={(isActive) => onChange({ ...form, isActive })}
        />
      </FormSection>
    </>
  );
}

export function SchemeNew() {
  const router = useRouter();
  const [id] = useState(() => uuidv7());
  const [form, setForm] = useState(() => emptyScheme(businessDateOf(new Date())));
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { create } = useCommissionMutation();
  const problems = schemeProblems(form);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    if (hasProblems(problems)) return;
    setError(null);
    create.mutate(schemeBody(id, form), {
      onSuccess: (saved) => {
        toast.success(`Scheme saved: ${saved.name}`);
        router.push(`${COMMISSIONS}/${saved.id}`);
      },
      onError: (caught) => setError(errorText(caught)),
    });
  };
  return (
    <>
      <PageHeader
        title="New commission scheme"
        breadcrumbs={[
          { label: "HR", href: "/hr" },
          { label: "Commission schemes", href: COMMISSIONS },
          { label: "New" },
        ]}
        description="Tiers of pay on a month's net sales, gross margin or quantity sold."
      />
      <FormLayout
        onSubmit={submit}
        dirty
        pending={create.isPending}
        submitLabel="Save scheme"
        onCancel={() => router.push(COMMISSIONS)}
        error={<FormError message={error} />}
      >
        <SchemeFields
          form={form}
          onChange={setForm}
          problems={tried ? problems : null}
          saved={false}
        />
      </FormLayout>
    </>
  );
}

// One scheme --------------------------------------------------------------------------------------

/** Names for the employees a scheme is limited to. */
function useEmployeeNames(ids: readonly string[]): Readonly<Record<string, string>> | null {
  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: ["hr", "employees", "one", id],
      queryFn: () => api.get<EmployeeDto>(`/employees/${encodeURIComponent(id)}`),
    })),
  });
  if (results.some((result) => result.isPending)) return null;
  return Object.fromEntries(
    results.flatMap((result) => (result.data ? [[result.data.id, result.data.name]] : [])),
  );
}

function SchemeSettings({ scheme }: { scheme: CommissionSchemeDto }) {
  const names = useEmployeeNames(scheme.rule.employeeIds ?? []);
  if (names === null) return <PageSkeleton rows={6} />;
  return <SchemeEditForm key={scheme.updatedAt} scheme={scheme} names={names} />;
}

function SchemeEditForm({
  scheme,
  names,
}: {
  scheme: CommissionSchemeDto;
  names: Readonly<Record<string, string>>;
}) {
  const saved = schemeForm(scheme, names);
  const [form, setForm] = useState<SchemeForm>(saved);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { update } = useCommissionMutation();
  const problems = schemeProblems(form);
  const changes = hasProblems(problems) ? {} : schemeChanges(scheme, form);
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    if (hasProblems(problems) || Object.keys(changes).length === 0) return;
    setError(null);
    update.mutate(
      { id: scheme.id, body: changes },
      {
        onSuccess: () => {
          setTried(false);
          toast.success("Saved");
        },
        onError: (caught) => setError(errorText(caught)),
      },
    );
  };
  return (
    <FormLayout
      onSubmit={submit}
      dirty={dirty}
      pending={update.isPending}
      submitLabel="Save changes"
      onCancel={dirty ? () => setForm(saved) : undefined}
      error={<FormError message={error} />}
    >
      <SchemeFields form={form} onChange={setForm} problems={tried ? problems : null} saved />
    </FormLayout>
  );
}

function RuleCard({ scheme }: { scheme: CommissionSchemeDto }) {
  const { rule } = scheme;
  const quantity = rule.basis === "quantity";
  const [amountPaisa, setAmountPaisa] = useState<Paisa | null>(null);
  const [amountQty, setAmountQty] = useState("");
  const pay = previewPay(rule, { amountPaisa, amountQty });
  return (
    <div className="flex max-w-240 flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>How it pays</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-[12rem_1fr]">
            <dt className="text-muted-foreground">Paid on</dt>
            <dd>{COMMISSION_BASIS_LABELS[rule.basis]} in a month</dd>
            <dt className="text-muted-foreground">Tiers</dt>
            <dd className="flex flex-col">
              {tierLines(rule).map((line) => (
                <span key={line}>{line}</span>
              ))}
              <span className="text-muted-foreground">{COMMISSION_METHOD_LABELS[rule.method]}</span>
            </dd>
            <dt className="text-muted-foreground">Nothing below</dt>
            <dd>{rule.minimum === 0 ? "No minimum" : amountText(rule.basis, rule.minimum)}</dd>
            <dt className="text-muted-foreground">Most a month</dt>
            <dd>{rule.capPaisa === null ? "No cap" : <Money value={paisa(rule.capPaisa)} />}</dd>
            <dt className="text-muted-foreground">Covers</dt>
            <dd>
              {rule.branchIds ? `${rule.branchIds.length} branches` : "Every branch"} ·{" "}
              {rule.categoryIds ? `${rule.categoryIds.length} categories` : "every category"} ·{" "}
              {rule.employeeIds ? `${rule.employeeIds.length} people` : "everyone who sells"}
            </dd>
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Try an amount</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field
            id="preview-amount"
            label={
              quantity
                ? "Units sold in a month"
                : `${COMMISSION_BASIS_LABELS[rule.basis]} in a month`
            }
          >
            {quantity ? (
              <Input
                id="preview-amount"
                inputMode="decimal"
                value={amountQty}
                onChange={(event) => setAmountQty(event.target.value)}
              />
            ) : (
              <MoneyInput id="preview-amount" value={amountPaisa} onChange={setAmountPaisa} />
            )}
          </Field>
          <p className="text-sm" role="status">
            {pay === null ? (
              <span className="text-muted-foreground">Type an amount to see the pay.</span>
            ) : (
              <>
                Pays <Money value={pay} className="font-semibold" />
              </>
            )}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

export function SchemePage({ id }: { id: string }) {
  const { can } = useSession();
  const scheme = useQuery({
    queryKey: commissionKeys.scheme(id),
    queryFn: () => api.get<CommissionSchemeDto>(`/commissions/schemes/${encodeURIComponent(id)}`),
  });
  const { update } = useCommissionMutation();
  if (scheme.isPending) return <PageSkeleton rows={8} />;
  if (scheme.isError)
    return <ErrorState error={scheme.error} onRetry={() => void scheme.refetch()} />;
  const data = scheme.data;
  const canEdit = can("commission.manage");
  return (
    <DocumentPage
      title={data.name}
      breadcrumbs={[
        { label: "HR", href: "/hr" },
        { label: "Commission schemes", href: COMMISSIONS },
        { label: data.name },
      ]}
      status={<StatusBadge status={data.isActive ? "active" : "inactive"} />}
      facts={[
        { label: "Paid on", value: COMMISSION_BASIS_LABELS[data.rule.basis] },
        { label: "Valid", value: validText(data) },
      ]}
      actions={
        canEdit
          ? [
              {
                label: data.isActive ? "Deactivate" : "Reactivate",
                icon: Power,
                disabled: update.isPending,
                onSelect: () =>
                  update.mutate(
                    { id: data.id, body: { isActive: !data.isActive } },
                    {
                      onSuccess: (next) =>
                        toast.success(next.isActive ? "Reactivated" : "Deactivated"),
                      onError: (caught) => toast.error(errorText(caught)),
                    },
                  ),
              },
            ]
          : []
      }
      tabs={[
        { value: "rule", label: "Rule", content: <RuleCard scheme={data} /> },
        {
          value: "earnings",
          label: "Earnings",
          content: <EarningsTable schemeId={data.id} />,
        },
        ...(canEdit
          ? [{ value: "settings", label: "Settings", content: <SchemeSettings scheme={data} /> }]
          : []),
      ]}
      timeline={{ entityType: "commission_scheme", entityId: data.id }}
    />
  );
}

// Earnings ----------------------------------------------------------------------------------------

const earningColumns: ColumnDef<CommissionEarningDto>[] = [
  {
    id: "employee",
    header: "Employee",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span className="font-medium">{row.original.employee.name}</span>
        <span className="font-mono text-xs text-muted-foreground">
          {row.original.employee.code}
        </span>
      </span>
    ),
    meta: { label: "Employee", sortField: "employee", csv: (row) => row.employee.name },
  },
  {
    id: "scheme",
    header: "Scheme",
    cell: ({ row }) => row.original.scheme.name,
    meta: { label: "Scheme", lowPriority: true, csv: (row) => row.scheme.name },
  },
  {
    id: "period",
    header: "Month",
    cell: ({ row }) => row.original.period,
    meta: { label: "Month", csv: (row) => row.period },
  },
  {
    id: "basis",
    header: "Measured",
    cell: ({ row }) => amountText(row.original.basis, row.original.basisAmount),
    meta: {
      label: "Measured",
      align: "right",
      csv: (row) => amountText(row.basis, row.basisAmount),
    },
  },
  {
    id: "amount",
    header: "Earned",
    cell: ({ row }) => <Money value={paisa(row.original.amountPaisa)} />,
    meta: {
      label: "Earned",
      align: "right",
      sortField: "amount",
      csv: (row) => formatTakaPlain(paisa(row.amountPaisa)),
    },
  },
  {
    id: "paid",
    header: "Paid",
    cell: ({ row }) =>
      row.original.payslipId ? (
        <Badge tone="success">On a payslip</Badge>
      ) : (
        <Badge tone="neutral">Not yet</Badge>
      ),
    meta: {
      label: "Paid",
      csv: (row) => (row.payslipId ? "On a payslip" : "Not yet"),
    },
  },
];

function CalculateDialog({
  open,
  onOpenChange,
  period,
  schemes,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  period: string;
  schemes: readonly CommissionSchemeDto[];
}) {
  const [month, setMonth] = useState(period);
  const [schemeId, setSchemeId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { calculate } = useCommissionMutation();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    calculate.mutate(
      { period: month, schemeId: schemeId === "" ? null : schemeId },
      {
        onSuccess: (result) => {
          toast.success(
            `${result.earnings.toLocaleString("en-US")} earnings for ${result.period}: ${formatTakaPlain(paisa(result.totalPaisa))} taka`,
          );
          onOpenChange(false);
        },
        onError: (caught) => setError(errorText(caught)),
      },
    );
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Work out commission</DialogTitle>
            <DialogDescription>
              Works out each person&apos;s earnings for the month from posted bills and returns.
              Running it again replaces the month&apos;s figures until a payroll run that pays them
              is approved.
            </DialogDescription>
          </DialogHeader>
          <Field id="calc-month" label="Month" required>
            <Input
              id="calc-month"
              type="month"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
            />
          </Field>
          <Field id="calc-scheme" label="Scheme">
            <SelectControl
              id="calc-scheme"
              value={schemeId}
              onChange={setSchemeId}
              placeholder="Every scheme valid that month"
              noneLabel="Every scheme valid that month"
              options={schemes.map((scheme) => ({ value: scheme.id, label: scheme.name }))}
            />
          </Field>
          <FormError message={error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={calculate.isPending || month === ""}>
              <Calculator aria-hidden />
              Work it out
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function useSchemes(active: "active" | "all") {
  return useQuery({
    queryKey: commissionKeys.schemes({ active, pageSize: EVERY_SCHEME }),
    queryFn: () =>
      api.get<CommissionSchemeDto[]>("/commissions/schemes", {
        query: { active, pageSize: EVERY_SCHEME, sort: "name" },
      }),
  });
}

function EarningsTable({ schemeId }: { schemeId?: string }) {
  const { me } = useSession();
  const schemes = useSchemes("all");
  const screen = useListScreen<CommissionEarningDto>({
    screen: schemeId ? "hr.commission-scheme-earnings" : "hr.commission-earnings",
    path: "/commissions/earnings",
    queryKey: (query) => commissionKeys.earnings({ ...query, schemeId }),
    sort: "-amount",
    filters: { period: "", schemeId: schemeId ?? "", branchId: "" },
  });
  const { state, update } = screen;
  return (
    <DataTable
      {...screen.tableProps}
      columns={earningColumns}
      getRowId={(row) => row.id}
      caption="Commission earnings"
      exportName="commission-earnings"
      toolbar={
        <FilterBar
          filters={[
            ...(schemeId
              ? []
              : [
                  {
                    key: "schemeId",
                    label: "Scheme",
                    value: state.filters.schemeId ?? "",
                    options: [
                      { value: "", label: "Every scheme" },
                      ...(schemes.data ?? []).map((scheme) => ({
                        value: scheme.id,
                        label: scheme.name,
                      })),
                    ],
                    onChange: (next: string) => update({ schemeId: next }),
                  },
                ]),
            {
              key: "branchId",
              label: "Branch",
              value: state.filters.branchId ?? "",
              options: [
                { value: "", label: "Every branch" },
                ...me.branches.map((branch) => ({ value: branch.id, label: branch.name })),
              ],
              onChange: (branchId) => update({ branchId }),
            },
          ]}
          activeCount={screen.activeCount}
          onClear={screen.clearFilters}
          extra={
            <div className="flex items-center gap-2">
              <label htmlFor="earnings-month" className="text-sm text-muted-foreground">
                Month
              </label>
              <Input
                id="earnings-month"
                type="month"
                className="w-44"
                value={state.filters.period ?? ""}
                onChange={(event) => update({ period: event.target.value })}
              />
            </div>
          }
        />
      }
      renderCard={(row) => (
        <div className="flex flex-col gap-1">
          <div className="flex items-start justify-between gap-2">
            <span className="font-medium">{row.employee.name}</span>
            <Money value={paisa(row.amountPaisa)} className="font-semibold" />
          </div>
          <span className="text-sm text-muted-foreground">
            {row.scheme.name} · {row.period} · {amountText(row.basis, row.basisAmount)}
          </span>
          <span className="text-xs text-muted-foreground">
            Worked out {formatDateTime(row.calculatedAt)}
          </span>
        </div>
      )}
      empty={
        <EmptyState
          icon={Coins}
          title={screen.filtered ? "No earnings match" : "No earnings worked out yet"}
          description={
            screen.filtered
              ? "Try another month or branch."
              : "Work out a month's commission to see what each person earned."
          }
        />
      }
    />
  );
}

export function CommissionEarnings() {
  const { can } = useSession();
  // Only active schemes can be worked out.
  const schemes = useSchemes("active");
  const [calculating, setCalculating] = useState(false);
  const thisMonth = monthOf(businessDateOf(new Date()));
  return (
    <>
      <PageHeader
        title="Commission earnings"
        breadcrumbs={[
          { label: "HR", href: "/hr" },
          { label: "Commission schemes", href: COMMISSIONS },
          { label: "Earnings" },
        ]}
        description="What each person earned from each scheme a month. The payroll run for the month pays them as a Commission line."
        primaryAction={
          can("commission.manage") ? (
            <Button onClick={() => setCalculating(true)}>
              <Calculator aria-hidden />
              Work out a month
            </Button>
          ) : undefined
        }
      />
      <EarningsTable />
      {calculating ? (
        <CalculateDialog
          open
          onOpenChange={setCalculating}
          period={thisMonth}
          schemes={schemes.data ?? []}
        />
      ) : null}
    </>
  );
}
