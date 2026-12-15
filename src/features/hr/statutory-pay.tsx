"use client";

import {
  businessDateOf,
  MATERNITY_STATUSES,
  paisa,
  SALARY_TAX_MODES,
  uuidv7,
  type EmployeeDto,
  type EmployeeListItemDto,
  type MaternityLeaveDto,
  type MaternityStatus,
  type Paisa,
  type SalaryTaxCertificateDto,
  type SalaryTaxMode,
  type SalaryTaxMonthDto,
  type SalaryTaxProfileDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Baby, Download, Landmark, Pencil, ReceiptText, XCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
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
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { useCashAccounts } from "@/features/cash/api";
import { fiscalYearLabel, fiscalYearOf } from "@/features/finance/leases-model";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api, ApiError } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { formatDate, formatDateTime } from "@/lib/format";
import { hrKeys, searchEmployees, useHrMutation } from "./api";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

type Tone = "neutral" | "info" | "success" | "warning" | "destructive";

export const MATERNITY_STATUS: Readonly<Record<MaternityStatus, { label: string; tone: Tone }>> = {
  planned: { label: "Planned", tone: "info" },
  on_leave: { label: "On leave", tone: "warning" },
  completed: { label: "Completed", tone: "success" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

const INELIGIBLE: Readonly<Record<NonNullable<MaternityLeaveDto["ineligibleReason"]>, string>> = {
  service_too_short: "Unpaid: she had not worked here for six months before the expected delivery.",
  living_children: "Unpaid: she already has two or more living children.",
};

const MODE_LABELS: Readonly<Record<SalaryTaxMode, string>> = {
  slab: "Worked out from the tax rates",
  fixed: "A fixed amount each month",
  none: "No tax withheld",
};

const today = () => businessDateOf(new Date());
const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const monthLabel = (period: string) =>
  new Date(`${period}-01T00:00:00Z`).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

function MaternityBadge({ status }: { status: MaternityStatus }) {
  const shown = MATERNITY_STATUS[status];
  return <Badge tone={shown.tone}>{shown.label}</Badge>;
}

// HRM-15 ------------------------------------------------------------------------------------------

const maternityRoute = (id: string) => `/hr/maternity/${id}`;

const maternityColumns: ColumnDef<MaternityLeaveDto>[] = [
  {
    id: "employee",
    header: "Employee",
    cell: ({ row }) => (
      <Link
        href={maternityRoute(row.original.id)}
        className="flex min-w-32 flex-col hover:underline"
      >
        <span className="font-medium">{row.original.employee.name}</span>
        <span className="font-mono text-xs text-muted-foreground">
          {row.original.employee.code}
        </span>
      </Link>
    ),
    meta: { label: "Employee", csv: (row) => row.employee.name },
  },
  {
    id: "startsOn",
    header: "Leave",
    cell: ({ row }) => `${formatDate(row.original.startsOn)} – ${formatDate(row.original.endsOn)}`,
    meta: {
      label: "Leave",
      sortField: "startsOn",
      csv: (row) => `${row.startsOn} – ${row.endsOn}`,
    },
  },
  {
    id: "expected",
    header: "Expected birth",
    cell: ({ row }) => formatDate(row.original.expectedDeliveryOn),
    meta: { label: "Expected birth", lowPriority: true, csv: (row) => row.expectedDeliveryOn },
  },
  {
    id: "benefit",
    header: "Benefit",
    cell: ({ row }) =>
      row.original.benefitEligible ? <Money value={paisa(row.original.benefitPaisa)} /> : "Unpaid",
    meta: {
      label: "Benefit",
      align: "right",
      csv: (row) => (row.benefitEligible ? (row.benefitPaisa / 100).toFixed(2) : "unpaid"),
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <MaternityBadge status={row.original.status} />,
    meta: { label: "Status", csv: (row) => MATERNITY_STATUS[row.status].label },
  },
];

/** HRM-15: maternity leaves, planned and taken. */
export function MaternityList() {
  const router = useRouter();
  const { can } = useSession();
  const screen = useListScreen<MaternityLeaveDto>({
    screen: "hr.maternity",
    path: "/maternity-leaves",
    queryKey: (query) => hrKeys.list("maternity", query),
    sort: "-startsOn",
    filters: { status: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Maternity leave"
        description="Sixteen weeks of leave, eight before and eight after the birth, with the benefit worked out from the three months' wages before the notice."
        actions={
          can("leave.approve")
            ? [
                {
                  label: "Record maternity leave",
                  icon: Baby,
                  onSelect: () => router.push("/hr/maternity/new"),
                },
              ]
            : []
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={maternityColumns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(maternityRoute(row.id))}
        caption="Maternity leave"
        exportName="maternity-leave"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...MATERNITY_STATUSES.map((status) => ({
                    value: status,
                    label: MATERNITY_STATUS[status].label,
                  })),
                ],
                onChange: (status) => update({ status }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(row) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{row.employee.name}</span>
              <MaternityBadge status={row.status} />
            </div>
            <span className="text-sm">
              {formatDate(row.startsOn)} – {formatDate(row.endsOn)}
            </span>
            <span className="text-sm text-muted-foreground">
              {row.benefitEligible ? (
                <>
                  Benefit <Money value={paisa(row.benefitPaisa)} />
                </>
              ) : (
                "Unpaid"
              )}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Baby}
            title={screen.filtered ? "No leave matches" : "No maternity leave"}
            description={
              screen.filtered
                ? "Try another status or clear the filter."
                : "Record it when an employee gives notice of her expected delivery."
            }
          />
        }
      />
    </>
  );
}

/** HRM-15: record a maternity leave from the employee's notice. */
export function MaternityNew() {
  const router = useRouter();
  const mutation = useHrMutation<MaternityLeaveDto>();
  const [id] = useState(uuidv7);
  const [employee, setEmployee] = useState<EmployeeListItemDto | null>(null);
  const [noticeOn, setNoticeOn] = useState(today);
  const [expected, setExpected] = useState("");
  const [startsOn, setStartsOn] = useState("");
  const [children, setChildren] = useState("0");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const eightWeeks = expected ? addDays(expected, -56) : undefined;
  // The leave starts no earlier than eight weeks before the birth, and not before the notice.
  const earliest = eightWeeks && noticeOn > eightWeeks ? noticeOn : eightWeeks;
  return (
    <>
      <PageHeader
        title="Record maternity leave"
        breadcrumbs={[{ label: "Maternity leave", href: "/hr/maternity" }, { label: "New" }]}
      />
      <FormLayout
        dirty={Boolean(employee || expected)}
        pending={mutation.isPending}
        submitLabel="Record leave"
        onCancel={() => router.push("/hr/maternity")}
        error={<FormError message={errors.form ?? null} />}
        onSubmit={(event) => {
          event.preventDefault();
          const problems: Record<string, string> = {};
          if (!employee) problems.employeeId = "Choose the employee";
          if (!expected) problems.expectedDeliveryOn = "Enter the expected date of birth";
          if (!startsOn) problems.startsOn = "Enter the first day of leave";
          if (!/^\d+$/.test(children.trim())) problems.livingChildren = "A whole number";
          if (Object.keys(problems).length > 0) return setErrors(problems);
          setErrors({});
          mutation.mutate(
            {
              method: "post",
              path: "/maternity-leaves",
              body: {
                id,
                employeeId: employee?.id,
                noticeOn,
                expectedDeliveryOn: expected,
                startsOn,
                livingChildren: Number(children),
                note: note.trim() || null,
              },
            },
            {
              onSuccess: (created) => {
                toast.success(`Maternity leave recorded for ${created.employee.name}`);
                router.push(maternityRoute(created.id));
              },
              onError: (failure) => {
                if (failure instanceof ApiError && failure.rule === "MATERNITY_LEAVE")
                  return setErrors({ form: failure.message });
                const fields: Record<string, string> = {};
                if (failure instanceof ApiError)
                  for (const issue of failure.fieldErrors) fields[issue.path] ??= issue.message;
                setErrors(
                  Object.keys(fields).length > 0 ? fields : { form: errorMessage(failure) },
                );
              },
            },
          );
        }}
      >
        <FormSection
          title="The notice"
          description="The rate is the wages of the three months before the notice divided by the days worked in them."
        >
          <Field id="maternity-employee" label="Employee" required error={errors.employeeId}>
            <EntityPicker<EmployeeListItemDto>
              id="maternity-employee"
              value={employee}
              onChange={setEmployee}
              search={searchEmployees}
              getKey={(value) => value.id}
              renderOption={(value) => `${value.code} · ${value.name}`}
              renderValue={(value) => `${value.code} · ${value.name}`}
              placeholder="Search employees"
              queryKey={["hr", "maternity", "employee-search"]}
            />
          </Field>
          <Field id="maternity-notice" label="Notice given on" required error={errors.noticeOn}>
            <Input
              {...describedBy("maternity-notice", errors.noticeOn)}
              type="date"
              value={noticeOn}
              onChange={(event) => setNoticeOn(event.target.value)}
            />
          </Field>
          <Field
            id="maternity-expected"
            label="Expected date of birth"
            required
            error={errors.expectedDeliveryOn}
          >
            <Input
              {...describedBy("maternity-expected", errors.expectedDeliveryOn)}
              type="date"
              value={expected}
              onChange={(event) => {
                setExpected(event.target.value);
                if (!startsOn && event.target.value) {
                  const start = addDays(event.target.value, -56);
                  setStartsOn(noticeOn > start ? noticeOn : start);
                }
              }}
            />
          </Field>
          <Field
            id="maternity-starts"
            label="Leave starts"
            required
            hint={
              earliest
                ? `From ${formatDate(earliest)} at the earliest (eight weeks before the birth, not before the notice)`
                : undefined
            }
            error={errors.startsOn}
          >
            <Input
              {...describedBy("maternity-starts", errors.startsOn)}
              type="date"
              value={startsOn}
              min={earliest}
              max={expected || undefined}
              onChange={(event) => setStartsOn(event.target.value)}
            />
          </Field>
          <Field
            id="maternity-children"
            label="Living children"
            required
            hint="With two or more the leave is unpaid"
            error={errors.livingChildren}
          >
            <Input
              {...describedBy("maternity-children", errors.livingChildren)}
              inputMode="numeric"
              value={children}
              onChange={(event) => setChildren(event.target.value)}
            />
          </Field>
          <Field id="maternity-note" label="Note" className="md:col-span-2">
            <Textarea
              id="maternity-note"
              value={note}
              maxLength={500}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
        </FormSection>
      </FormLayout>
    </>
  );
}

/** HRM-15: one maternity leave — dates, eligibility, how the benefit was worked out. */
export function MaternityPage({ id }: { id: string }) {
  const { can } = useSession();
  const [dialog, setDialog] = useState<"delivery" | "cancel" | null>(null);
  const mutation = useHrMutation<MaternityLeaveDto>();
  const item = useQuery({
    queryKey: hrKeys.one("maternity", id),
    queryFn: () => api.get<MaternityLeaveDto>(`/maternity-leaves/${id}`),
  });
  const crumbs = [{ label: "Maternity leave", href: "/hr/maternity" }];
  if (item.isPending || item.isError)
    return (
      <>
        <PageHeader title="Maternity leave" breadcrumbs={crumbs} />
        {item.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={item.error} onRetry={() => void item.refetch()} />
        )}
      </>
    );
  const data = item.data;
  const approve = can("leave.approve");
  const live = data.status === "planned" || data.status === "on_leave";
  return (
    <>
      <DocumentPage
        title={data.employee.name}
        breadcrumbs={[...crumbs, { label: data.employee.name }]}
        status={<MaternityBadge status={data.status} />}
        facts={[
          {
            label: "Employee",
            value: (
              <Link
                href={`/hr/employees/${data.employee.id}`}
                className="font-mono underline underline-offset-2"
              >
                {data.employee.code}
              </Link>
            ),
          },
          {
            label: "Leave",
            value: `${formatDate(data.startsOn)} – ${formatDate(data.endsOn)} (${data.days} days)`,
          },
          { label: "Expected birth", value: formatDate(data.expectedDeliveryOn) },
          {
            label: "Born",
            value: data.deliveredOn ? formatDate(data.deliveredOn) : "Not yet recorded",
          },
        ]}
        primaryAction={
          approve && live && !data.deliveredOn ? (
            <Button onClick={() => setDialog("delivery")}>
              <Baby aria-hidden />
              Record the birth
            </Button>
          ) : undefined
        }
        actions={
          approve && data.status === "planned"
            ? [
                {
                  label: "Cancel the leave",
                  icon: XCircle,
                  destructive: true,
                  onSelect: () => setDialog("cancel"),
                },
              ]
            : []
        }
        tabs={[
          {
            value: "benefit",
            label: "Benefit",
            content: (
              <div className="flex max-w-2xl flex-col gap-4">
                {data.benefitEligible ? null : (
                  <Alert tone="warning" title="No maternity benefit">
                    {data.ineligibleReason ? INELIGIBLE[data.ineligibleReason] : "Unpaid leave."}
                  </Alert>
                )}
                <dl className="grid gap-x-6 gap-y-3 rounded-lg border bg-card p-4 text-sm sm:grid-cols-2">
                  <Fact label="Notice given">{formatDate(data.noticeOn)}</Fact>
                  <Fact label="Living children">{String(data.livingChildren)}</Fact>
                  <Fact label="Months the rate is based on">
                    {data.basis.months.map(monthLabel).join(", ") || "—"}
                  </Fact>
                  <Fact label="Wages earned in them">
                    <Money value={paisa(data.basis.wagesPaisa)} />
                  </Fact>
                  <Fact label="Days worked in them">{String(data.basis.daysWorked)}</Fact>
                  <Fact label="Daily rate">
                    <Money value={paisa(data.dailyRatePaisa)} />
                  </Fact>
                  <Fact label={`Benefit for ${data.days} days`}>
                    {data.benefitEligible ? (
                      <Money value={paisa(data.benefitPaisa)} className="font-semibold" />
                    ) : (
                      "Unpaid"
                    )}
                  </Fact>
                </dl>
                <p className="text-sm text-muted-foreground">
                  Each month&apos;s payslip during the leave shows the days on leave and the benefit
                  in place of the salary.
                </p>
                {data.note ? <p className="text-sm">{data.note}</p> : null}
                <p className="text-sm text-muted-foreground">
                  Recorded {formatDateTime(data.createdAt)}
                  {data.createdBy ? ` by ${data.createdBy.name}` : ""}
                </p>
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "maternity_leave", entityId: data.id }}
      />
      <Dialog
        open={dialog === "delivery"}
        onOpenChange={(open) => (open ? undefined : setDialog(null))}
      >
        <DialogContent>
          {dialog === "delivery" ? (
            <DeliveryForm data={data} onDone={() => setDialog(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={dialog === "cancel"}
        onOpenChange={(open) => (open ? undefined : setDialog(null))}
        title="Cancel this maternity leave?"
        description="Only before it starts. Say why."
        confirmLabel="Cancel the leave"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            { method: "post", path: `/maternity-leaves/${data.id}/cancel`, body: { reason } },
            {
              onSuccess: () => {
                toast.success("Maternity leave cancelled");
                setDialog(null);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
    </>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function DeliveryForm({ data, onDone }: { data: MaternityLeaveDto; onDone: () => void }) {
  const mutation = useHrMutation<MaternityLeaveDto>();
  const [deliveredOn, setDeliveredOn] = useState(today);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate(
          {
            method: "post",
            path: `/maternity-leaves/${data.id}/delivery`,
            body: { deliveredOn },
          },
          {
            onSuccess: () => {
              toast.success("Birth recorded");
              onDone();
            },
            onError: (failure) =>
              setProblem(
                failure instanceof ApiError && failure.fieldErrors.length > 0
                  ? failure.fieldErrors.map((issue) => issue.message).join(" ")
                  : errorMessage(failure),
              ),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Record the birth</DialogTitle>
        <DialogDescription>The eight weeks after the birth count from this day.</DialogDescription>
      </DialogHeader>
      <Field id="maternity-born" label="Born on" required>
        <Input
          id="maternity-born"
          type="date"
          value={deliveredOn}
          max={today()}
          onChange={(event) => setDeliveredOn(event.target.value)}
        />
      </Field>
      {problem ? <FormError message={problem} /> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          Record
        </Button>
      </DialogFooter>
    </form>
  );
}

// HRM-17 ------------------------------------------------------------------------------------------

function useFiscalYears() {
  const current = fiscalYearOf(today());
  return {
    current,
    options: [0, 1, 2, 3].map((back) => ({
      value: String(current - back),
      label: fiscalYearLabel(current - back),
    })),
  };
}

/** HRM-17: the employee's tax on salary — how it is withheld, this year's estimate, certificate. */
export function EmployeeTaxTab({ employee }: { employee: EmployeeDto }) {
  const { can } = useSession();
  const [editing, setEditing] = useState(false);
  const years = useFiscalYears();
  const [year, setYear] = useState(String(years.current));
  const profile = useQuery({
    queryKey: hrKeys.one("tax-profile", employee.id),
    queryFn: () => api.get<SalaryTaxProfileDto>(`/employees/${employee.id}/tax-profile`),
  });
  const certificate = useQuery({
    queryKey: hrKeys.list("tax-certificate", { employeeId: employee.id, year }),
    queryFn: () =>
      api.get<SalaryTaxCertificateDto>(`/employees/${employee.id}/salary-tax-certificate`, {
        query: { fiscalYearStart: year },
      }),
    enabled: can("payroll.view"),
  });
  const download = () =>
    api
      .download(
        `/employees/${employee.id}/salary-tax-certificate/pdf`,
        `tax-certificate-${employee.code}-${year}.pdf`,
        { query: { fiscalYearStart: year } },
      )
      .then(({ blob, fileName }) => saveBlob(fileName, blob))
      .catch((failure: unknown) => toast.error(errorMessage(failure)));
  if (profile.isPending) return <PageSkeleton rows={2} />;
  if (profile.isError)
    return <ErrorState error={profile.error} onRetry={() => void profile.refetch()} />;
  const data = profile.data;
  const estimate = data.estimate;
  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <section className="flex flex-col gap-3" aria-labelledby="tax-how-title">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="tax-how-title" className="font-semibold">
            How tax is withheld
          </h2>
          {can("salary.manage") && !editing ? (
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              <Pencil aria-hidden />
              Change
            </Button>
          ) : null}
        </div>
        {editing ? (
          <TaxProfileForm employee={employee} profile={data} onDone={() => setEditing(false)} />
        ) : (
          <dl className="grid gap-x-6 gap-y-3 rounded-lg border bg-card p-4 text-sm sm:grid-cols-2">
            <Fact label="Method">{MODE_LABELS[data.mode]}</Fact>
            {data.mode === "fixed" && data.fixedMonthlyPaisa !== null ? (
              <Fact label="Each month">
                <Money value={paisa(data.fixedMonthlyPaisa)} />
              </Fact>
            ) : null}
            <Fact label="Declared investment this year">
              <Money value={paisa(data.investmentPaisa)} />
            </Fact>
          </dl>
        )}
        {estimate && data.mode === "slab" ? (
          <dl
            className="grid gap-x-6 gap-y-2 rounded-lg border bg-card p-4 text-sm sm:grid-cols-2"
            aria-label="This year's estimate"
          >
            <Fact label="Salary for the year">
              <Money value={paisa(estimate.annualIncomePaisa)} />
            </Fact>
            <Fact label="Exempt">
              <Money value={paisa(estimate.exemptPaisa)} />
            </Fact>
            <Fact label="Taxable income">
              <Money value={paisa(estimate.taxableIncomePaisa)} />
            </Fact>
            <Fact label="Tax before rebate">
              <Money value={paisa(estimate.grossTaxPaisa)} />
            </Fact>
            <Fact label="Investment rebate">
              <Money value={paisa(estimate.rebatePaisa)} />
            </Fact>
            <Fact label="Tax for the year">
              <Money value={paisa(estimate.annualTaxPaisa)} className="font-semibold" />
            </Fact>
            <Fact label="Withheld each month">
              <Money value={paisa(estimate.monthlyPaisa)} className="font-semibold" />
            </Fact>
          </dl>
        ) : null}
      </section>
      {can("payroll.view") ? (
        <section className="flex flex-col gap-3" aria-labelledby="tax-certificate-title">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="tax-certificate-title" className="font-semibold">
              Certificate of tax deducted
            </h2>
            <div className="flex flex-wrap items-end gap-2">
              <Field id="tax-year" label="Tax year" className="w-36">
                <SelectControl
                  id="tax-year"
                  value={year}
                  onChange={setYear}
                  placeholder="Year"
                  options={years.options}
                />
              </Field>
              <Button variant="outline" onClick={() => void download()}>
                <Download aria-hidden />
                PDF
              </Button>
            </div>
          </div>
          {certificate.isPending ? (
            <PageSkeleton rows={2} />
          ) : certificate.isError ? (
            <ErrorState error={certificate.error} onRetry={() => void certificate.refetch()} />
          ) : certificate.data.months.length === 0 ? (
            <p className="text-sm text-muted-foreground">No salary paid in this tax year.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border bg-card">
              <table className="w-full text-sm">
                <caption className="sr-only">Tax deducted by month</caption>
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th scope="col" className="px-4 py-2 font-medium">
                      Month
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">
                      Salary
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">
                      Tax
                    </th>
                    <th scope="col" className="px-4 py-2 font-medium">
                      Deposited
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {certificate.data.months.map((month) => (
                    <tr key={month.period} className="border-b last:border-0">
                      <th scope="row" className="px-4 py-2 text-left font-normal">
                        {monthLabel(month.period)}
                      </th>
                      <td className="px-4 py-2 text-right tabular-nums">
                        <Money value={paisa(month.grossPaisa)} />
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums">
                        <Money value={paisa(month.taxPaisa)} />
                      </td>
                      <td className="px-4 py-2">
                        {month.depositedOn
                          ? `${formatDate(month.depositedOn)} · ${month.challanNo ?? ""}`
                          : "Not yet"}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t font-medium">
                    <th scope="row" className="px-4 py-2 text-left">
                      Year
                    </th>
                    <td className="px-4 py-2 text-right tabular-nums">
                      <Money value={paisa(certificate.data.totalGrossPaisa)} />
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      <Money value={paisa(certificate.data.totalTaxPaisa)} />
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}

function TaxProfileForm({
  employee,
  profile,
  onDone,
}: {
  employee: EmployeeDto;
  profile: SalaryTaxProfileDto;
  onDone: () => void;
}) {
  const mutation = useHrMutation<SalaryTaxProfileDto>();
  const [mode, setMode] = useState<SalaryTaxMode>(profile.mode);
  const [fixed, setFixed] = useState<Paisa | null>(
    profile.fixedMonthlyPaisa === null ? null : paisa(profile.fixedMonthlyPaisa),
  );
  const [investment, setInvestment] = useState<Paisa | null>(paisa(profile.investmentPaisa));
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <form
      noValidate
      className="flex flex-col gap-4 rounded-lg border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (mode === "fixed" && (fixed === null || fixed < 0))
          return setErrors({ fixedMonthlyPaisa: "Give the monthly amount" });
        if (errors.fixedMonthlyPaisa || errors.investmentPaisa) return;
        mutation.mutate(
          {
            method: "put",
            path: `/employees/${employee.id}/tax-profile`,
            body: {
              mode,
              fixedMonthlyPaisa: mode === "fixed" ? fixed : null,
              investmentPaisa: investment ?? 0,
            },
          },
          {
            onSuccess: () => {
              toast.success("Tax settings saved");
              onDone();
            },
            onError: (failure) => setErrors({ form: errorMessage(failure) }),
          },
        );
      }}
    >
      <Field id="tax-mode" label="Method" required>
        <SelectControl
          id="tax-mode"
          value={mode}
          onChange={(value) => setMode(value as SalaryTaxMode)}
          placeholder="Choose"
          options={SALARY_TAX_MODES.map((value) => ({ value, label: MODE_LABELS[value] }))}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        {mode === "fixed" ? (
          <Field
            id="tax-fixed"
            label="Each month"
            required
            hint="As set by the employee's own return"
            error={errors.fixedMonthlyPaisa}
          >
            <MoneyInput
              {...describedBy("tax-fixed", errors.fixedMonthlyPaisa)}
              value={fixed}
              onChange={(value) => {
                setFixed(value);
                setErrors((current) => ({ ...current, fixedMonthlyPaisa: "" }));
              }}
              onInputError={(message) =>
                setErrors((current) => ({ ...current, fixedMonthlyPaisa: message ?? "" }))
              }
            />
          </Field>
        ) : null}
        <Field
          id="tax-investment"
          label="Declared investment this year"
          hint="Savings certificates, DPS, insurance premiums … for the rebate"
          error={errors.investmentPaisa || undefined}
        >
          <MoneyInput
            {...describedBy("tax-investment", errors.investmentPaisa || undefined)}
            value={investment}
            onChange={(value) => {
              setInvestment(value);
              setErrors((current) => ({ ...current, investmentPaisa: "" }));
            }}
            onInputError={(message) =>
              setErrors((current) => ({ ...current, investmentPaisa: message ?? "" }))
            }
          />
        </Field>
      </div>
      {errors.form ? <FormError message={errors.form} /> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          Save
        </Button>
      </div>
    </form>
  );
}

/** HRM-17: tax withheld from salaries each month and its deposit to the treasury. */
export function SalaryTaxScreen() {
  const { can } = useSession();
  const years = useFiscalYears();
  const [year, setYear] = useState(String(years.current));
  const [depositing, setDepositing] = useState<SalaryTaxMonthDto | null>(null);
  const months = useQuery({
    queryKey: hrKeys.list("salary-tax", { year }),
    queryFn: () =>
      api.get<SalaryTaxMonthDto[]>("/salary-tax", { query: { fiscalYearStart: year } }),
  });
  const action = (month: SalaryTaxMonthDto) =>
    month.deposit ? (
      <span>
        {formatDate(month.deposit.depositedOn)}{" "}
        <span className="text-muted-foreground">· challan {month.deposit.challanNo}</span>
      </span>
    ) : month.withheldPaisa > 0 && can("payroll.approve") ? (
      <Button
        size="sm"
        variant="outline"
        onClick={() => setDepositing(month)}
        aria-label={`Record the deposit for ${monthLabel(month.period)}`}
      >
        <Landmark aria-hidden />
        Record deposit
      </Button>
    ) : month.withheldPaisa > 0 ? (
      "Not yet"
    ) : (
      "Nothing to deposit"
    );
  return (
    <>
      <PageHeader
        title="Tax on salaries"
        description="Income tax withheld from salaries each month (section 86), due at the treasury by the 15th of the next month, and each deposit's challan."
      />
      <Field id="salary-tax-year" label="Tax year" className="w-40">
        <SelectControl
          id="salary-tax-year"
          value={year}
          onChange={setYear}
          placeholder="Year"
          options={years.options}
        />
      </Field>
      {months.isPending ? (
        <PageSkeleton rows={4} />
      ) : months.isError ? (
        <ErrorState error={months.error} onRetry={() => void months.refetch()} />
      ) : months.data.length === 0 ? (
        <EmptyState
          icon={ReceiptText}
          title="Nothing withheld this year"
          description="Months appear once a payroll that withholds tax is approved."
        />
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-lg border bg-card md:block">
            <table className="w-full text-sm">
              <caption className="sr-only">Tax withheld by month</caption>
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th scope="col" className="px-4 py-2 font-medium">
                    Month
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Employees
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Withheld
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Due
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Deposited
                  </th>
                </tr>
              </thead>
              <tbody>
                {months.data.map((month) => (
                  <tr key={month.period} className="border-b last:border-0">
                    <th scope="row" className="px-4 py-2 text-left font-normal">
                      {monthLabel(month.period)}
                    </th>
                    <td className="px-4 py-2 text-right tabular-nums">{month.employees}</td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      <Money value={paisa(month.withheldPaisa)} />
                    </td>
                    <td className="px-4 py-2">
                      <span className="flex flex-wrap items-center gap-1">
                        {formatDate(month.dueOn)}
                        {month.overdue ? <Badge tone="destructive">Overdue</Badge> : null}
                      </span>
                    </td>
                    <td className="px-4 py-2">{action(month)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-col gap-2 md:hidden" aria-label="Tax withheld by month">
            {months.data.map((month) => (
              <li
                key={month.period}
                className="flex flex-col gap-1 rounded-lg border bg-card p-4 text-sm"
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="font-medium">{monthLabel(month.period)}</span>
                  <Money value={paisa(month.withheldPaisa)} className="font-semibold" />
                </span>
                <span className="flex flex-wrap items-center gap-1 text-muted-foreground">
                  {month.employees} employees · due {formatDate(month.dueOn)}
                  {month.overdue ? <Badge tone="destructive">Overdue</Badge> : null}
                </span>
                <span className="self-start">{action(month)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <Dialog
        open={depositing !== null}
        onOpenChange={(open) => (open ? undefined : setDepositing(null))}
      >
        <DialogContent>
          {depositing ? (
            <DepositForm month={depositing} onDone={() => setDepositing(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function DepositForm({ month, onDone }: { month: SalaryTaxMonthDto; onDone: () => void }) {
  const mutation = useHrMutation();
  const [id] = useState(uuidv7);
  const [accountId, setAccountId] = useState("");
  const [challan, setChallan] = useState("");
  const [depositedOn, setDepositedOn] = useState(today);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const banks = useCashAccounts({ type: "bank", status: "active" });
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const problems: Record<string, string> = {};
        if (!accountId) problems.cashAccountId = "Choose the bank account";
        if (!challan.trim()) problems.challanNo = "Enter the challan number";
        if (Object.keys(problems).length > 0) return setErrors(problems);
        mutation.mutate(
          {
            method: "post",
            path: "/salary-tax/deposits",
            body: {
              id,
              period: month.period,
              cashAccountId: accountId,
              challanNo: challan.trim(),
              depositedOn,
            },
          },
          {
            onSuccess: () => {
              toast.success(`Tax for ${monthLabel(month.period)} deposited`);
              onDone();
            },
            onError: (failure) =>
              setErrors({
                form:
                  failure instanceof ApiError && failure.rule === "SALARY_TAX_DEPOSIT"
                    ? "This month has already been deposited, or nothing was withheld"
                    : errorMessage(failure),
              }),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Deposit for {monthLabel(month.period)}</DialogTitle>
        <DialogDescription>
          <Money value={paisa(month.withheldPaisa)} /> withheld from {month.employees} employees,
          paid to the treasury from a bank account.
        </DialogDescription>
      </DialogHeader>
      <Field id="deposit-account" label="Paid from" required error={errors.cashAccountId}>
        <WithQuickCreate entity="cashAccount" onCreated={(created) => setAccountId(created.id)}>
          <SelectControl
            id="deposit-account"
            value={accountId}
            onChange={setAccountId}
            placeholder={banks.isPending ? "Loading…" : "Choose a bank account"}
            invalid={Boolean(errors.cashAccountId)}
            describedById={errors.cashAccountId ? "deposit-account-error" : undefined}
            options={(banks.data ?? []).map((account) => ({
              value: account.id,
              label: account.name,
            }))}
          />
        </WithQuickCreate>
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="deposit-challan" label="Challan number" required error={errors.challanNo}>
          <Input
            {...describedBy("deposit-challan", errors.challanNo)}
            value={challan}
            maxLength={60}
            autoComplete="off"
            onChange={(event) => setChallan(event.target.value)}
          />
        </Field>
        <Field id="deposit-date" label="Deposited on" required>
          <Input
            id="deposit-date"
            type="date"
            value={depositedOn}
            onChange={(event) => setDepositedOn(event.target.value)}
          />
        </Field>
      </div>
      {errors.form ? <FormError message={errors.form} /> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          Record deposit
        </Button>
      </DialogFooter>
    </form>
  );
}
