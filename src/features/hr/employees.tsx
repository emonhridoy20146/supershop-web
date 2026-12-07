"use client";

import {
  businessDateOf,
  EMPLOYEE_STATUSES,
  paisa,
  salaryTotals,
  SALARY_COMPONENTS,
  uuidv7,
  type EmployeeDocumentDto,
  type EmployeeDto,
  type EmployeeListItemDto,
  type FileDto,
  type Paisa,
  type SalaryComponent,
  type SalaryStructureDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  BadgeCheck,
  Banknote,
  Briefcase,
  Building,
  CalendarDays,
  CalendarHeart,
  ClipboardCheck,
  DoorOpen,
  FilePlus2,
  FileText,
  HandCoins,
  ListChecks,
  PartyPopper,
  Pencil,
  Plus,
  Trash2,
  UserPlus,
  Users,
  Wallet,
  Baby,
  Percent,
  ReceiptText,
  Scale,
  ShieldAlert,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { ImageUploadButton } from "@/components/image-upload";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge, type Status } from "@/components/status-badge";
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
import { detailedError } from "@/features/finance/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatDateTime, formatPhone } from "@/lib/format";
import {
  COMPONENT_LABELS,
  COMPONENT_ORDER,
  EMPLOYEE_STATUS_LABELS,
  GENDER_LABELS,
  hrKeys,
  PAID_BY_LABELS,
  useDepartments,
  useDesignations,
  useHrMutation,
} from "./api";
import { EmployeeConsentsTab } from "./compliance";
import { EmployeeForm } from "./employee-form";
import { EmployeeTaxTab } from "./statutory-pay";
import { LeaveBalances } from "./leave";
import { PayslipList } from "./payroll";

const route = (id: string) => `/hr/employees/${id}`;

/** HRM-01…05: people, their time and their leave; each tab for those who may see it. */
export function HrNav() {
  const { can } = useSession();
  const tabs: (SectionTab & { readonly show: boolean })[] = [
    { href: "/hr/employees", label: "Employees", icon: Users, show: can("employee.view") },
    { href: "/hr/rosters", label: "Rosters", icon: CalendarDays, show: can("roster.view") },
    {
      href: "/hr/attendance",
      label: "Attendance",
      icon: ClipboardCheck,
      show: can("attendance.view"),
    },
    {
      href: "/hr/leave",
      label: "Leave",
      icon: CalendarHeart,
      show: can("leave.view"),
      match: (pathname) => pathname === "/hr/leave",
    },
    { href: "/hr/leave/types", label: "Kinds of leave", icon: ListChecks, show: can("leave.view") },
    { href: "/hr/maternity", label: "Maternity", icon: Baby, show: can("leave.view") },
    {
      href: "/hr/holidays",
      label: "Holidays",
      icon: PartyPopper,
      show: can("leave.view") || can("roster.view"),
    },
    { href: "/hr/payroll", label: "Payroll", icon: Banknote, show: can("payroll.view") },
    { href: "/hr/advances", label: "Advances", icon: HandCoins, show: can("payroll.view") },
    {
      href: "/hr/commissions",
      label: "Commissions",
      icon: Percent,
      show: can("commission.view"),
    },
    {
      href: "/hr/salary-tax",
      label: "Tax on salaries",
      icon: ReceiptText,
      show: can("payroll.view"),
    },
    {
      href: "/hr/settlements",
      label: "Final settlements",
      icon: DoorOpen,
      show: can("payroll.view"),
    },
    {
      href: "/hr/committee",
      label: "Complaints committee",
      icon: Scale,
      show: can("employee.view") || can("hr.case.manage"),
    },
    { href: "/hr/cases", label: "Complaints", icon: ShieldAlert, show: can("hr.case.manage") },
    { href: "/hr/departments", label: "Departments", icon: Building, show: can("employee.view") },
    {
      href: "/hr/designations",
      label: "Designations",
      icon: Briefcase,
      show: can("employee.view"),
    },
  ];
  return <SectionTabs label="People" tabs={tabs.filter((tab) => tab.show)} />;
}

const STATUS_TONE: Readonly<Record<EmployeeListItemDto["status"], Status>> = {
  active: "active",
  on_leave: "pending",
  suspended: "locked",
  separated: "inactive",
};

function EmployeeStatus({ employee }: { employee: Pick<EmployeeListItemDto, "status"> }) {
  return (
    <StatusBadge
      status={STATUS_TONE[employee.status]}
      label={EMPLOYEE_STATUS_LABELS[employee.status]}
    />
  );
}

const columns: ColumnDef<EmployeeListItemDto>[] = [
  {
    id: "code",
    header: "Code",
    cell: ({ row }) => <span className="font-mono text-sm">{row.original.code}</span>,
    meta: { label: "Code", sortField: "code", csv: (employee) => employee.code },
  },
  {
    id: "name",
    header: "Name",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span className="font-medium">{row.original.name}</span>
        {row.original.phone ? (
          <span className="text-xs text-muted-foreground">{formatPhone(row.original.phone)}</span>
        ) : null}
      </span>
    ),
    meta: { label: "Name", sortField: "name", csv: (employee) => employee.name },
  },
  {
    id: "designation",
    header: "Designation",
    cell: ({ row }) => row.original.designation?.name ?? "—",
    meta: { label: "Designation", csv: (employee) => employee.designation?.name ?? "" },
  },
  {
    id: "department",
    header: "Department",
    cell: ({ row }) => row.original.department?.name ?? "—",
    meta: {
      label: "Department",
      lowPriority: true,
      csv: (employee) => employee.department?.name ?? "",
    },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => row.original.branch.code,
    meta: { label: "Branch", csv: (employee) => employee.branch.code },
  },
  {
    id: "joined",
    header: "Joined",
    cell: ({ row }) => formatDate(row.original.joinedOn),
    meta: {
      label: "Joined",
      sortField: "joinedOn",
      lowPriority: true,
      csv: (employee) => employee.joinedOn,
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <EmployeeStatus employee={row.original} />,
    meta: { label: "Status", csv: (employee) => EMPLOYEE_STATUS_LABELS[employee.status] },
  },
];

/** HRM-01: everyone on the payroll, by branch, department and status. */
export function EmployeesList() {
  const router = useRouter();
  const { me, can } = useSession();
  const departments = useDepartments("all");
  const designations = useDesignations("all");
  const screen = useListScreen<EmployeeListItemDto>({
    screen: "hr.employees",
    path: "/employees",
    queryKey: (query) => hrKeys.list("employees", query),
    sort: "code",
    filters: { branchId: "", departmentId: "", designationId: "", status: "current" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Employees"
        description="Everyone who works for the business: where they work, their job, their papers and their salary."
        primaryAction={
          can("employee.manage") ? (
            <Button asChild>
              <Link href="/hr/employees/new">
                <UserPlus aria-hidden />
                New employee
              </Link>
            </Button>
          ) : undefined
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(employee) => employee.id}
        onOpen={(employee) => router.push(route(employee.id))}
        caption="Employees"
        exportName="employees"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Name, code or mobile",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "current",
                options: [
                  { value: "current", label: "Still with us" },
                  ...EMPLOYEE_STATUSES.map((value) => ({
                    value,
                    label: EMPLOYEE_STATUS_LABELS[value],
                  })),
                  { value: "all", label: "Everyone" },
                ],
                onChange: (value) => update({ status: value }),
              },
              {
                key: "branchId",
                label: "Branch",
                value: state.filters.branchId || "any",
                options: [
                  { value: "any", label: "Every branch" },
                  ...me.branches.map((branch) => ({
                    value: branch.id,
                    label: `${branch.code} · ${branch.name}`,
                  })),
                ],
                onChange: (value) => update({ branchId: value === "any" ? "" : value }),
              },
              {
                key: "departmentId",
                label: "Department",
                value: state.filters.departmentId || "any",
                options: [
                  { value: "any", label: "Every department" },
                  ...(departments.data ?? []).map((row) => ({ value: row.id, label: row.name })),
                ],
                onChange: (value) => update({ departmentId: value === "any" ? "" : value }),
              },
              {
                key: "designationId",
                label: "Designation",
                value: state.filters.designationId || "any",
                options: [
                  { value: "any", label: "Every designation" },
                  ...(designations.data ?? []).map((row) => ({ value: row.id, label: row.name })),
                ],
                onChange: (value) => update({ designationId: value === "any" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
          />
        }
        renderCard={(employee) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{employee.name}</span>
              <EmployeeStatus employee={employee} />
            </div>
            <span className="text-sm text-muted-foreground">
              <span className="font-mono">{employee.code}</span> ·{" "}
              {employee.designation?.name ?? "No designation"} · {employee.branch.code}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Users}
            title="No employees"
            description={
              can("employee.manage")
                ? "Add the people who work here to plan rosters, keep attendance and run payroll."
                : "Nobody matches these filters."
            }
          />
        }
      />
    </>
  );
}

export function useEmployee(id: string) {
  return useQuery({
    queryKey: hrKeys.one("employees", id),
    queryFn: () => api.get<EmployeeDto>(`/employees/${encodeURIComponent(id)}`),
  });
}

/** HRM-01/02: one person — their details, papers and salary. */
export function EmployeePage({ id }: { id: string }) {
  const { can } = useSession();
  const employee = useEmployee(id);
  const crumbs = [{ label: "Employees", href: "/hr/employees" }];
  if (employee.isPending || employee.isError)
    return (
      <>
        <PageHeader title="Employee" breadcrumbs={crumbs} />
        {employee.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={employee.error} onRetry={() => void employee.refetch()} />
        )}
      </>
    );
  const data = employee.data;
  const salary = data.currentSalary;
  const facts: { label: string; value: ReactNode }[] = [
    { label: "Code", value: <span className="font-mono">{data.code}</span> },
    { label: "Branch", value: data.branch.code },
    ...(data.designation ? [{ label: "Designation", value: data.designation.name }] : []),
    ...(salary ? [{ label: "Net salary", value: <Money value={paisa(salary.netPaisa)} /> }] : []),
  ];
  return (
    <DocumentPage
      title={data.name}
      breadcrumbs={[...crumbs, { label: data.name }]}
      status={<EmployeeStatus employee={data} />}
      facts={facts}
      primaryAction={
        can("employee.manage") ? (
          <Button asChild>
            <Link href={`${route(data.id)}/edit`}>
              <Pencil aria-hidden />
              Edit
            </Link>
          </Button>
        ) : undefined
      }
      tabs={[
        { value: "profile", label: "Profile", content: <Profile employee={data} /> },
        { value: "documents", label: "Documents", content: <Documents employee={data} /> },
        { value: "consents", label: "Consents", content: <EmployeeConsentsTab employee={data} /> },
        ...(can("leave.view")
          ? [
              {
                value: "leave",
                label: "Leave",
                content: <LeaveBalances employeeId={data.id} />,
              },
            ]
          : []),
        ...(can("salary.view")
          ? [
              { value: "salary", label: "Salary", content: <Salary employee={data} /> },
              {
                value: "tax",
                label: "Income tax",
                content: <EmployeeTaxTab employee={data} />,
              },
            ]
          : []),
        ...(can("payroll.view")
          ? [
              {
                value: "payslips",
                label: "Payslips",
                content: <PayslipList employeeId={data.id} />,
              },
            ]
          : []),
      ]}
      timeline={{ entityType: "employee", entityId: data.id }}
    />
  );
}

function Facts({ rows }: { rows: readonly (readonly [string, ReactNode])[] }) {
  return (
    <dl className="grid gap-3 text-sm sm:grid-cols-2">
      {rows.map(([label, value]) => (
        <div key={label} className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Profile({ employee }: { employee: EmployeeDto }) {
  const paidTo =
    employee.paymentMethod === "bank"
      ? `${employee.bankName ?? ""} · ${employee.bankAccountNo ?? ""}`
      : employee.paymentMethod === "mfs"
        ? `${employee.mfsProvider ?? ""} · ${employee.mfsNumber ? formatPhone(employee.mfsNumber) : ""}`
        : "Cash";
  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="profile-person" className="flex flex-col gap-3">
        <h2 id="profile-person" className="text-base font-semibold">
          Person
        </h2>
        <Facts
          rows={[
            ["Gender", employee.gender ? GENDER_LABELS[employee.gender] : "—"],
            ["Date of birth", employee.dateOfBirth ? formatDate(employee.dateOfBirth) : "—"],
            [
              "National ID",
              <span key="n" className="font-mono">
                {employee.nidNo ?? "—"}
              </span>,
            ],
            ["TIN", employee.tin ?? "—"],
            ["Mobile", employee.phone ? formatPhone(employee.phone) : "—"],
            ["E-mail", employee.email ?? "—"],
            ["Address", employee.address ?? "—"],
            [
              "Emergency contact",
              employee.emergencyContact
                ? `${employee.emergencyContact.name} (${employee.emergencyContact.relation}) · ${formatPhone(employee.emergencyContact.phone)}`
                : "—",
            ],
          ]}
        />
      </section>
      <section aria-labelledby="profile-work" className="flex flex-col gap-3">
        <h2 id="profile-work" className="text-base font-semibold">
          Work
        </h2>
        <Facts
          rows={[
            ["Branch", `${employee.branch.code} · ${employee.branch.name}`],
            ["Department", employee.department?.name ?? "—"],
            [
              "Designation",
              employee.designation
                ? `${employee.designation.name}${employee.designation.grade ? ` (${employee.designation.grade})` : ""}`
                : "—",
            ],
            ["Joined", formatDate(employee.joinedOn)],
            ...(employee.leftOn
              ? ([["Left", formatDate(employee.leftOn)]] as const)
              : ([] as const)),
            ["Staff account", employee.user?.name ?? "Not linked"],
            ["Salary paid by", `${PAID_BY_LABELS[employee.paymentMethod]} · ${paidTo}`],
          ]}
        />
      </section>
    </div>
  );
}

function fileHref(document: EmployeeDocumentDto) {
  return `/api/v1/files/${document.file.id}/content`;
}

function Documents({ employee }: { employee: EmployeeDto }) {
  const { can } = useSession();
  const manage = can("employee.manage");
  const mutation = useHrMutation();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<EmployeeDocumentDto | null>(null);
  const documents = useQuery({
    queryKey: hrKeys.list("employee-documents", { id: employee.id }),
    queryFn: () => api.get<EmployeeDocumentDto[]>(`/employees/${employee.id}/documents`),
  });
  return (
    <div className="flex flex-col gap-3">
      {manage ? (
        <Button variant="outline" className="self-start" onClick={() => setAdding(true)}>
          <FilePlus2 aria-hidden />
          Add a document
        </Button>
      ) : null}
      {documents.isPending ? (
        <PageSkeleton rows={2} />
      ) : documents.isError ? (
        <ErrorState error={documents.error} onRetry={() => void documents.refetch()} />
      ) : documents.data.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No documents"
          description="Appointment letter, NID copy, certificates and the like, kept private."
        />
      ) : (
        <ul className="flex flex-col divide-y rounded-md border text-sm" aria-label="Documents">
          {documents.data.map((document) => (
            <li key={document.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3">
              <span className="min-w-0 flex-1 basis-48">
                <a
                  href={fileHref(document)}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium underline-offset-2 hover:underline"
                >
                  {document.title}
                </a>
                <span className="block text-xs text-muted-foreground">
                  {document.file.name ?? document.file.mime} · added{" "}
                  {formatDateTime(document.uploadedAt)}
                  {document.uploadedBy ? ` by ${document.uploadedBy.name}` : ""}
                </span>
              </span>
              {document.expiresOn ? (
                <Badge tone={document.expired ? "destructive" : "neutral"}>
                  {document.expired ? "Expired" : "Valid to"} {formatDate(document.expiresOn)}
                </Badge>
              ) : null}
              {manage ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setRemoving(document)}
                  aria-label={`Remove ${document.title}`}
                >
                  <Trash2 aria-hidden />
                  Remove
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent>
          {adding ? (
            <DocumentForm employeeId={employee.id} onDone={() => setAdding(false)} />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => (open ? null : setRemoving(null))}
        title={`Remove ${removing?.title ?? "the document"}?`}
        description="The file is no longer kept with this employee. The audit log keeps a record."
        confirmLabel="Remove"
        destructive
        pending={mutation.isPending}
        onConfirm={() =>
          removing &&
          mutation.mutate(
            {
              method: "delete",
              path: `/employees/${employee.id}/documents/${removing.id}`,
            },
            {
              onSuccess: () => {
                toast.success(`${removing.title} removed`);
                setRemoving(null);
              },
              onError: (failure) => toast.error(detailedError(failure)),
            },
          )
        }
      />
    </div>
  );
}

function DocumentForm({ employeeId, onDone }: { employeeId: string; onDone: () => void }) {
  const mutation = useHrMutation<EmployeeDocumentDto>();
  const [id] = useState(uuidv7);
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<FileDto | null>(null);
  const [expiresOn, setExpiresOn] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (title.trim() === "") return setProblem("Say what the document is");
        if (!file) return setProblem("Choose the file");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: `/employees/${employeeId}/documents`,
            body: { id, title: title.trim(), fileId: file.id, expiresOn: expiresOn || null },
          },
          {
            onSuccess: () => {
              toast.success(`${title.trim()} added`);
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Add a document</DialogTitle>
        <DialogDescription>A PDF or a photo, up to 10 MB. Only HR can open it.</DialogDescription>
      </DialogHeader>
      <Field id="document-title" label="What it is" required>
        <Input
          id="document-title"
          value={title}
          maxLength={120}
          placeholder="e.g. Appointment letter"
          onChange={(event) => setTitle(event.target.value)}
        />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <ImageUploadButton purpose="employee_document" onUploaded={setFile}>
          <FilePlus2 aria-hidden />
          {file ? "Choose another file" : "Choose the file"}
        </ImageUploadButton>
        {file ? (
          <span className="flex items-center gap-1 text-sm">
            <BadgeCheck aria-hidden className="size-4 text-success-strong" />
            {file.originalName ?? "File ready"}
          </span>
        ) : null}
      </div>
      <Field id="document-expires" label="Valid until" hint="For a contract or a certificate">
        <Input
          id="document-expires"
          type="date"
          value={expiresOn}
          onChange={(event) => setExpiresOn(event.target.value)}
        />
      </Field>
      <FormError message={problem ?? (mutation.isError ? detailedError(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Add document
        </Button>
      </DialogFooter>
    </form>
  );
}

function Salary({ employee }: { employee: EmployeeDto }) {
  const { can } = useSession();
  const [adding, setAdding] = useState(false);
  const structures = useQuery({
    queryKey: hrKeys.list("salary-structures", { id: employee.id }),
    queryFn: () => api.get<SalaryStructureDto[]>(`/employees/${employee.id}/salary-structures`),
  });
  const today = businessDateOf(new Date());
  const ordered = [...(structures.data ?? [])].sort((a, b) =>
    b.effectiveFrom.localeCompare(a.effectiveFrom),
  );
  const inForce = ordered.find((structure) => structure.effectiveFrom <= today) ?? null;
  return (
    <div className="flex flex-col gap-3">
      {can("salary.manage") && employee.status !== "separated" ? (
        <Button variant="outline" className="self-start" onClick={() => setAdding(true)}>
          <Plus aria-hidden />
          {ordered.length === 0 ? "Set the salary" : "New salary from a date"}
        </Button>
      ) : null}
      {structures.isPending ? (
        <PageSkeleton rows={2} />
      ) : structures.isError ? (
        <ErrorState error={structures.error} onRetry={() => void structures.refetch()} />
      ) : ordered.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title="No salary set"
          description="Set the basic and allowances; payroll uses the salary in force each month."
        />
      ) : (
        <ul className="flex flex-col gap-3" aria-label="Salary history">
          {ordered.map((structure) => (
            <li key={structure.id} className="rounded-lg border p-4 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium">
                  From {formatDate(structure.effectiveFrom)}
                  {structure.id === inForce?.id ? (
                    <Badge tone="success" className="ml-2">
                      In force
                    </Badge>
                  ) : structure.effectiveFrom > today ? (
                    <Badge tone="info" className="ml-2">
                      Coming
                    </Badge>
                  ) : null}
                </span>
                <span>
                  Net <Money value={paisa(structure.netPaisa)} className="font-semibold" />
                </span>
              </div>
              <dl className="mt-3 grid gap-x-6 gap-y-1 sm:grid-cols-2">
                {[...structure.components]
                  .sort(
                    (a, b) =>
                      COMPONENT_ORDER.indexOf(a.component) - COMPONENT_ORDER.indexOf(b.component),
                  )
                  .map((line, index) => (
                    <div key={`${line.component}-${index}`} className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">
                        {line.label ?? COMPONENT_LABELS[line.component]}
                      </dt>
                      <dd>
                        {line.component === "deduction" ? "−" : ""}
                        <Money value={paisa(line.amountPaisa)} />
                      </dd>
                    </div>
                  ))}
                <div className="flex justify-between gap-3 border-t pt-1 font-medium sm:col-span-2">
                  <dt>Gross</dt>
                  <dd>
                    <Money value={paisa(structure.grossPaisa)} />
                  </dd>
                </div>
              </dl>
              {structure.note ? (
                <p className="mt-2 text-xs text-muted-foreground">{structure.note}</p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="md:max-w-2xl">
          {adding ? (
            <SalaryForm employee={employee} start={inForce} onDone={() => setAdding(false)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

interface SalaryLine {
  readonly key: string;
  readonly component: SalaryComponent;
  readonly label: string;
  readonly amount: Paisa | null;
}

const FIXED: readonly SalaryComponent[] = ["basic", "house_rent", "medical", "conveyance"];

/** HRM-02: a new salary from a date; earlier ones stay as they were. */
function SalaryForm({
  employee,
  start,
  onDone,
}: {
  employee: EmployeeDto;
  start: SalaryStructureDto | null;
  onDone: () => void;
}) {
  const mutation = useHrMutation<SalaryStructureDto>();
  const [id] = useState(uuidv7);
  const [effectiveFrom, setEffectiveFrom] = useState(businessDateOf(new Date()));
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<SalaryLine[]>(() =>
    start
      ? start.components.map((line) => ({
          key: uuidv7(),
          component: line.component,
          label: line.label ?? "",
          amount: paisa(line.amountPaisa),
        }))
      : FIXED.map((component) => ({ key: uuidv7(), component, label: "", amount: null })),
  );
  const [problem, setProblem] = useState<string | null>(null);
  const totals = salaryTotals(
    lines.map((line) => ({ component: line.component, amountPaisa: line.amount ?? 0 })),
  );
  const setLine = (key: string, change: Partial<SalaryLine>) =>
    setLines(lines.map((line) => (line.key === key ? { ...line, ...change } : line)));
  const usedFixed = new Set(
    lines.filter((line) => FIXED.includes(line.component)).map((line) => line.component),
  );
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const filled = lines.filter((line) => line.amount !== null && line.amount > 0);
        if (!filled.some((line) => line.component === "basic"))
          return setProblem("A salary has a basic");
        if (
          filled.some(
            (line) =>
              (line.component === "other" || line.component === "deduction") &&
              line.label.trim() === "",
          )
        )
          return setProblem("Name each other allowance and deduction");
        if (totals.netPaisa < 0) return setProblem("Deductions are more than the gross");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: `/employees/${employee.id}/salary-structures`,
            body: {
              id,
              effectiveFrom,
              components: filled.map((line) => ({
                component: line.component,
                label: line.label.trim() || null,
                amountPaisa: line.amount ?? 0,
              })),
              note: note.trim() || null,
            },
          },
          {
            onSuccess: () => {
              toast.success(`Salary from ${formatDate(effectiveFrom)} saved`);
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>{start ? "New salary from a date" : "Set the salary"}</DialogTitle>
        <DialogDescription>
          {employee.name}: monthly amounts. Payroll uses the salary in force in each month.
        </DialogDescription>
      </DialogHeader>
      <Field id="salary-from" label="From" required>
        <Input
          id="salary-from"
          type="date"
          value={effectiveFrom}
          min={employee.joinedOn}
          onChange={(event) => setEffectiveFrom(event.target.value)}
        />
      </Field>
      <ul className="flex flex-col gap-2" aria-label="Components">
        {lines.map((line) => {
          const named = line.component === "other" || line.component === "deduction";
          return (
            <li
              key={line.key}
              className="grid gap-2 rounded-md border p-2 sm:grid-cols-[1fr_1fr_9rem_auto] sm:items-center sm:border-0 sm:p-0"
            >
              <SelectControl
                id={`salary-${line.key}-component`}
                ariaLabel="Component"
                value={line.component}
                onChange={(value) => setLine(line.key, { component: value as SalaryComponent })}
                placeholder="Component"
                options={SALARY_COMPONENTS.filter(
                  (component) =>
                    component === line.component ||
                    !FIXED.includes(component) ||
                    !usedFixed.has(component),
                ).map((component) => ({ value: component, label: COMPONENT_LABELS[component] }))}
              />
              {named ? (
                <Input
                  aria-label={`${COMPONENT_LABELS[line.component]} name`}
                  value={line.label}
                  maxLength={60}
                  placeholder={
                    line.component === "deduction" ? "e.g. Advance recovery" : "e.g. Mobile"
                  }
                  onChange={(event) => setLine(line.key, { label: event.target.value })}
                />
              ) : (
                <span className="hidden sm:block" />
              )}
              <MoneyInput
                aria-label={`${line.label.trim() || COMPONENT_LABELS[line.component]} amount`}
                value={line.amount}
                onChange={(amount) => setLine(line.key, { amount })}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove ${line.label.trim() || COMPONENT_LABELS[line.component]}`}
                onClick={() => setLines(lines.filter((entry) => entry.key !== line.key))}
                disabled={lines.length === 1}
              >
                <Trash2 aria-hidden />
              </Button>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            setLines([...lines, { key: uuidv7(), component: "other", label: "", amount: null }])
          }
        >
          <Plus aria-hidden />
          Allowance
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            setLines([...lines, { key: uuidv7(), component: "deduction", label: "", amount: null }])
          }
        >
          <Plus aria-hidden />
          Deduction
        </Button>
      </div>
      <dl className="grid grid-cols-3 gap-2 rounded-md bg-muted p-3 text-sm" aria-live="polite">
        <div>
          <dt className="text-muted-foreground">Gross</dt>
          <dd>
            <Money value={totals.grossPaisa} className="font-medium" />
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Deductions</dt>
          <dd>
            <Money value={totals.deductionsPaisa} className="font-medium" />
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Net</dt>
          <dd>
            <Money value={totals.netPaisa} className="font-semibold" />
          </dd>
        </div>
      </dl>
      <Field id="salary-note" label="Note" hint="e.g. Yearly increment">
        <Textarea
          id="salary-note"
          value={note}
          maxLength={300}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <FormError message={problem ?? (mutation.isError ? detailedError(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Save salary
        </Button>
      </DialogFooter>
    </form>
  );
}

/** The add and edit pages around the form. */
export function EmployeeNewPage({ children }: { children: ReactNode }) {
  return (
    <>
      <PageHeader
        title="New employee"
        breadcrumbs={[{ label: "Employees", href: "/hr/employees" }, { label: "New employee" }]}
      />
      {children}
    </>
  );
}

/** HRM-01: edit an employee's master record. */
export function EmployeeEditPage({ id }: { id: string }) {
  const employee = useEmployee(id);
  const crumbs = [{ label: "Employees", href: "/hr/employees" }];
  if (employee.isPending || employee.isError)
    return (
      <>
        <PageHeader title="Edit employee" breadcrumbs={crumbs} />
        {employee.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={employee.error} onRetry={() => void employee.refetch()} />
        )}
      </>
    );
  return (
    <>
      <PageHeader
        title={`Edit ${employee.data.name}`}
        breadcrumbs={[
          ...crumbs,
          { label: employee.data.name, href: route(employee.data.id) },
          { label: "Edit" },
        ]}
      />
      <EmployeeForm key={employee.data.updatedAt} employee={employee.data} />
    </>
  );
}
