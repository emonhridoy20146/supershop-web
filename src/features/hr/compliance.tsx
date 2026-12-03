"use client";

import {
  businessDateOf,
  COMMITTEE_PROBLEM_LABELS,
  COMMITTEE_ROLES,
  CONSENT_KIND_LABELS,
  CONSENT_KINDS,
  EMPLOYEE_GENDERS,
  HR_CASE_NEXT,
  HR_CASE_STATUSES,
  uuidv7,
  type CommitteeDto,
  type CommitteeMemberDto,
  type CommitteeRole,
  type ConsentKind,
  type EmployeeConsentDto,
  type EmployeeDto,
  type EmployeeGender,
  type EmployeeListItemDto,
  type FileDto,
  type HrCaseDto,
  type HrCaseStatus,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  BadgeCheck,
  FilePlus2,
  FileSignature,
  Gavel,
  MessageSquarePlus,
  ShieldAlert,
  UserMinus,
  UserPlus,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { ImageUploadButton } from "@/components/image-upload";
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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api, ApiError } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { GENDER_LABELS, hrKeys, searchEmployees, useHrMutation } from "./api";

type Tone = "neutral" | "info" | "success" | "warning" | "destructive";

export const CASE_STATUS: Readonly<Record<HrCaseStatus, { label: string; tone: Tone }>> = {
  received: { label: "Received", tone: "info" },
  investigating: { label: "Under inquiry", tone: "warning" },
  resolved: { label: "Resolved", tone: "success" },
  dismissed: { label: "Dismissed", tone: "neutral" },
};

const ROLE_LABELS: Readonly<Record<CommitteeRole, string>> = {
  chair: "Chair",
  member: "Member",
  external_member: "Outside member",
};

const today = () => businessDateOf(new Date());

function SimpleDialog({
  open,
  onOpenChange,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>{open ? children : null}</DialogContent>
    </Dialog>
  );
}

// HRM-14 / HRM-18: consents -----------------------------------------------------------------------

/** Whether the consent is in force today. */
function inForce(consent: EmployeeConsentDto): boolean {
  const day = today();
  return consent.grantedOn <= day && (consent.revokedOn === null || consent.revokedOn > day);
}

/** HRM-14, HRM-18: the employee's written consents, on the employee page. */
export function EmployeeConsentsTab({ employee }: { employee: EmployeeDto }) {
  const { can } = useSession();
  const manage = can("employee.manage");
  const [granting, setGranting] = useState(false);
  const [revoking, setRevoking] = useState<EmployeeConsentDto | null>(null);
  const consents = useQuery({
    queryKey: hrKeys.list("consents", { employeeId: employee.id }),
    queryFn: () => api.get<EmployeeConsentDto[]>(`/employees/${employee.id}/consents`),
  });
  if (consents.isPending) return <PageSkeleton rows={2} />;
  if (consents.isError)
    return <ErrorState error={consents.error} onRetry={() => void consents.refetch()} />;
  const missing = CONSENT_KINDS.filter(
    (kind) =>
      !consents.data.some((consent) => consent.kind === kind && inForce(consent)) &&
      (kind === "digital_wage" || employee.gender === "female"),
  );
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        The law needs a worker&apos;s written consent before wages are paid into a bank account or a
        mobile wallet, and before a woman works between 10 pm and 6 am. Keep the signed form with
        it.
      </p>
      {missing.length > 0 ? (
        <Alert tone="info" title="Not on record">
          {missing.map((kind) => CONSENT_KIND_LABELS[kind]).join("; ")}.
        </Alert>
      ) : null}
      {manage ? (
        <Button className="self-start" onClick={() => setGranting(true)}>
          <FileSignature aria-hidden />
          Record a consent
        </Button>
      ) : null}
      {consents.data.length === 0 ? (
        <EmptyState
          icon={FileSignature}
          title="No consents recorded"
          description="Record one when the employee signs the consent form."
        />
      ) : (
        <ul className="flex flex-col divide-y rounded-md border" aria-label="Consents">
          {consents.data.map((consent) => (
            <li key={consent.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 p-3 text-sm">
              <div className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{CONSENT_KIND_LABELS[consent.kind]}</span>
                  {inForce(consent) ? (
                    <Badge tone="success">In force</Badge>
                  ) : consent.revokedOn ? (
                    <Badge tone="neutral">Withdrawn</Badge>
                  ) : (
                    <Badge tone="info">From {formatDate(consent.grantedOn)}</Badge>
                  )}
                </span>
                <span className="text-muted-foreground">
                  Signed {formatDate(consent.grantedOn)}
                  {consent.revokedOn ? ` · withdrawn ${formatDate(consent.revokedOn)}` : ""}
                  {consent.recordedBy ? ` · recorded by ${consent.recordedBy.name}` : ""}
                </span>
                {consent.fileId ? (
                  <a
                    href={`/api/v1/files/${consent.fileId}/content`}
                    target="_blank"
                    rel="noreferrer"
                    className="self-start underline-offset-2 hover:underline"
                  >
                    The signed form
                  </a>
                ) : null}
              </div>
              {manage && consent.revokedOn === null ? (
                <Button variant="outline" size="sm" onClick={() => setRevoking(consent)}>
                  Withdraw
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <SimpleDialog open={granting} onOpenChange={setGranting}>
        <GrantConsentForm employee={employee} onDone={() => setGranting(false)} />
      </SimpleDialog>
      <SimpleDialog
        open={revoking !== null}
        onOpenChange={(open) => (open ? undefined : setRevoking(null))}
      >
        {revoking ? (
          <RevokeConsentForm
            employee={employee}
            consent={revoking}
            onDone={() => setRevoking(null)}
          />
        ) : null}
      </SimpleDialog>
    </div>
  );
}

function GrantConsentForm({ employee, onDone }: { employee: EmployeeDto; onDone: () => void }) {
  const mutation = useHrMutation<EmployeeConsentDto>();
  const [id] = useState(uuidv7);
  const kinds = CONSENT_KINDS.filter(
    (kind) => kind === "digital_wage" || employee.gender === "female",
  );
  const [kind, setKind] = useState<ConsentKind | "">(kinds.length === 1 ? (kinds[0] ?? "") : "");
  const [grantedOn, setGrantedOn] = useState(today);
  const [file, setFile] = useState<FileDto | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!kind) return setProblem("Choose what the consent is for");
        if (!grantedOn) return setProblem("Enter the day it was signed");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: `/employees/${employee.id}/consents`,
            body: { id, kind, grantedOn, fileId: file?.id ?? null },
          },
          {
            onSuccess: () => {
              toast.success("Consent recorded");
              onDone();
            },
            onError: (failure) => setProblem(errorMessage(failure)),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Record a consent</DialogTitle>
        <DialogDescription>
          {employee.name}&apos;s signed consent. Attach the scanned form.
        </DialogDescription>
      </DialogHeader>
      <Field id="consent-kind" label="Consent to" required>
        <SelectControl
          id="consent-kind"
          value={kind}
          onChange={(value) => setKind(value as ConsentKind)}
          placeholder="Choose"
          options={kinds.map((value) => ({ value, label: CONSENT_KIND_LABELS[value] }))}
        />
      </Field>
      <Field id="consent-date" label="Signed on" required>
        <Input
          id="consent-date"
          type="date"
          value={grantedOn}
          onChange={(event) => setGrantedOn(event.target.value)}
        />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <ImageUploadButton purpose="employee_document" onUploaded={setFile}>
          <FilePlus2 aria-hidden />
          {file ? "Choose another file" : "Attach the signed form"}
        </ImageUploadButton>
        {file ? (
          <span className="flex items-center gap-1 text-sm">
            <BadgeCheck aria-hidden className="size-4 text-success-strong" />
            {file.originalName ?? "File ready"}
          </span>
        ) : null}
      </div>
      {problem ? <FormError message={problem} /> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          Record consent
        </Button>
      </DialogFooter>
    </form>
  );
}

function RevokeConsentForm({
  employee,
  consent,
  onDone,
}: {
  employee: EmployeeDto;
  consent: EmployeeConsentDto;
  onDone: () => void;
}) {
  const mutation = useHrMutation();
  const [revokedOn, setRevokedOn] = useState(today);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!revokedOn) return setProblem("Enter the day it is withdrawn");
        mutation.mutate(
          {
            method: "post",
            path: `/employees/${employee.id}/consents/${consent.id}/revoke`,
            body: { revokedOn },
          },
          {
            onSuccess: () => {
              toast.success("Consent withdrawn");
              onDone();
            },
            onError: (failure) => setProblem(errorMessage(failure)),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Withdraw this consent?</DialogTitle>
        <DialogDescription>
          {CONSENT_KIND_LABELS[consent.kind]}. From this day{" "}
          {consent.kind === "digital_wage"
            ? "wages must be paid in cash."
            : "she cannot be rostered between 10 pm and 6 am."}
        </DialogDescription>
      </DialogHeader>
      <Field id="consent-revoked" label="Withdrawn from" required>
        <Input
          id="consent-revoked"
          type="date"
          value={revokedOn}
          min={consent.grantedOn}
          onChange={(event) => setRevokedOn(event.target.value)}
        />
      </Field>
      {problem ? <FormError message={problem} /> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="destructive" disabled={mutation.isPending}>
          Withdraw
        </Button>
      </DialogFooter>
    </form>
  );
}

// HRM-19: committee -------------------------------------------------------------------------------

/** HRM-19: the harassment complaint committee and whether it meets the guideline. */
export function CommitteeScreen() {
  const { can } = useSession();
  const manage = can("hr.case.manage");
  const [date, setDate] = useState(today);
  const [adding, setAdding] = useState(false);
  const [ending, setEnding] = useState<CommitteeMemberDto | null>(null);
  const committee = useQuery({
    queryKey: hrKeys.list("committee", { date }),
    queryFn: () => api.get<CommitteeDto>("/hr-committee", { query: { date } }),
    enabled: Boolean(date),
  });
  return (
    <>
      <PageHeader
        title="Complaints committee"
        description="The committee that hears complaints of sexual harassment. The High Court guideline asks for at least five members, most of them women, a woman as chair and at least two from outside the business."
        actions={
          manage ? [{ label: "Add a member", icon: UserPlus, onSelect: () => setAdding(true) }] : []
        }
      />
      <Field id="committee-date" label="On" className="w-44">
        <Input
          id="committee-date"
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
        />
      </Field>
      {committee.isPending ? (
        <PageSkeleton rows={3} />
      ) : committee.isError ? (
        <ErrorState error={committee.error} onRetry={() => void committee.refetch()} />
      ) : (
        <>
          {committee.data.problems.length > 0 ? (
            <Alert tone="warning" title="The committee does not meet the guideline">
              <ul className="list-disc pl-5">
                {committee.data.problems.map((problem) => (
                  <li key={problem}>{COMMITTEE_PROBLEM_LABELS[problem]}</li>
                ))}
              </ul>
            </Alert>
          ) : (
            <Alert tone="success" title="The committee meets the guideline" />
          )}
          {committee.data.members.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No members on this day"
              description="Add the chair and the members, including two from outside the business."
            />
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Committee members">
              {committee.data.members.map((member) => (
                <li key={member.id} className="flex flex-col gap-1 rounded-lg border bg-card p-4">
                  <span className="flex flex-wrap items-start justify-between gap-2">
                    <span className="font-medium break-words">{member.name}</span>
                    <Badge tone={member.role === "chair" ? "info" : "neutral"}>
                      {ROLE_LABELS[member.role]}
                    </Badge>
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {GENDER_LABELS[member.gender]}
                    {member.organisation ? ` · ${member.organisation}` : ""}
                    {member.phone ? ` · ${member.phone}` : ""}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    Since {formatDate(member.fromDate)}
                    {member.toDate ? ` until ${formatDate(member.toDate)}` : ""}
                  </span>
                  {member.employeeId ? (
                    <Link
                      href={`/hr/employees/${member.employeeId}`}
                      className="self-start text-sm underline-offset-2 hover:underline"
                    >
                      Employee record
                    </Link>
                  ) : null}
                  {manage && member.toDate === null ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-1 self-start"
                      onClick={() => setEnding(member)}
                      aria-label={`End ${member.name}'s membership`}
                    >
                      <UserMinus aria-hidden />
                      End membership
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <SimpleDialog open={adding} onOpenChange={setAdding}>
        <AddMemberForm onDone={() => setAdding(false)} />
      </SimpleDialog>
      <SimpleDialog
        open={ending !== null}
        onOpenChange={(open) => (open ? undefined : setEnding(null))}
      >
        {ending ? <EndMemberForm member={ending} onDone={() => setEnding(null)} /> : null}
      </SimpleDialog>
    </>
  );
}

function AddMemberForm({ onDone }: { onDone: () => void }) {
  const mutation = useHrMutation<CommitteeMemberDto>();
  const [id] = useState(uuidv7);
  const [role, setRole] = useState<CommitteeRole | "">("");
  const [employee, setEmployee] = useState<EmployeeListItemDto | null>(null);
  const [name, setName] = useState("");
  const [gender, setGender] = useState<EmployeeGender | "">("");
  const [organisation, setOrganisation] = useState("");
  const [phone, setPhone] = useState("");
  const [fromDate, setFromDate] = useState(today);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const outside = role === "external_member";
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const problems: Record<string, string> = {};
        if (!role) problems.role = "Choose the role";
        if (!outside && !employee) problems.employeeId = "Choose the employee";
        if (outside && !name.trim()) problems.name = "Enter the name";
        if (!gender) problems.gender = "Choose";
        if (Object.keys(problems).length > 0) return setErrors(problems);
        setErrors({});
        mutation.mutate(
          {
            method: "post",
            path: "/hr-committee/members",
            body: {
              id,
              employeeId: outside ? null : (employee?.id ?? null),
              name: outside ? name.trim() : (employee?.name ?? name.trim()),
              gender,
              role,
              organisation: organisation.trim() || null,
              phone: phone.trim() || null,
              fromDate,
            },
          },
          {
            onSuccess: () => {
              toast.success("Member added");
              onDone();
            },
            onError: (failure) => {
              const fields: Record<string, string> = {};
              if (failure instanceof ApiError)
                for (const issue of failure.fieldErrors) fields[issue.path] ??= issue.message;
              setErrors(Object.keys(fields).length > 0 ? fields : { form: errorMessage(failure) });
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Add a committee member</DialogTitle>
        <DialogDescription>
          A member of staff, or someone from outside, ideally from an organisation working on
          women&apos;s rights.
        </DialogDescription>
      </DialogHeader>
      <Field id="member-role" label="Role" required error={errors.role}>
        <SelectControl
          id="member-role"
          value={role}
          onChange={(value) => setRole(value as CommitteeRole)}
          placeholder="Choose"
          invalid={Boolean(errors.role)}
          describedById={errors.role ? "member-role-error" : undefined}
          options={COMMITTEE_ROLES.map((value) => ({ value, label: ROLE_LABELS[value] }))}
        />
      </Field>
      {outside ? (
        <>
          <Field id="member-name" label="Name" required error={errors.name}>
            <Input
              {...describedBy("member-name", errors.name)}
              value={name}
              maxLength={120}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field id="member-organisation" label="Organisation">
            <Input
              id="member-organisation"
              value={organisation}
              maxLength={160}
              onChange={(event) => setOrganisation(event.target.value)}
            />
          </Field>
        </>
      ) : (
        <Field id="member-employee" label="Employee" required error={errors.employeeId}>
          <EntityPicker<EmployeeListItemDto>
            id="member-employee"
            value={employee}
            onChange={setEmployee}
            search={searchEmployees}
            getKey={(value) => value.id}
            renderOption={(value) => `${value.code} · ${value.name}`}
            renderValue={(value) => `${value.code} · ${value.name}`}
            placeholder="Search employees"
            queryKey={["hr", "committee", "employee-search"]}
          />
        </Field>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="member-gender" label="Gender" required error={errors.gender}>
          <SelectControl
            id="member-gender"
            value={gender}
            onChange={(value) => setGender(value as EmployeeGender)}
            placeholder="Choose"
            invalid={Boolean(errors.gender)}
            describedById={errors.gender ? "member-gender-error" : undefined}
            options={EMPLOYEE_GENDERS.map((value) => ({ value, label: GENDER_LABELS[value] }))}
          />
        </Field>
        <Field id="member-phone" label="Phone">
          <Input
            id="member-phone"
            value={phone}
            maxLength={20}
            inputMode="tel"
            onChange={(event) => setPhone(event.target.value)}
          />
        </Field>
        <Field id="member-from" label="Member from" required>
          <Input
            id="member-from"
            type="date"
            value={fromDate}
            onChange={(event) => setFromDate(event.target.value)}
          />
        </Field>
      </div>
      {errors.form ? <FormError message={errors.form} /> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          Add member
        </Button>
      </DialogFooter>
    </form>
  );
}

function EndMemberForm({ member, onDone }: { member: CommitteeMemberDto; onDone: () => void }) {
  const mutation = useHrMutation();
  const [toDate, setToDate] = useState(today);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate(
          { method: "post", path: `/hr-committee/members/${member.id}/end`, body: { toDate } },
          {
            onSuccess: () => {
              toast.success(`${member.name} left the committee`);
              onDone();
            },
            onError: (failure) => setProblem(errorMessage(failure)),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>End {member.name}&apos;s membership?</DialogTitle>
        <DialogDescription>
          The committee is checked against the guideline without them from the next day.
        </DialogDescription>
      </DialogHeader>
      <Field id="member-to" label="Last day" required>
        <Input
          id="member-to"
          type="date"
          value={toDate}
          min={member.fromDate}
          onChange={(event) => setToDate(event.target.value)}
        />
      </Field>
      {problem ? <FormError message={problem} /> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="destructive" disabled={mutation.isPending}>
          End membership
        </Button>
      </DialogFooter>
    </form>
  );
}

// HRM-19: cases -----------------------------------------------------------------------------------

const caseRoute = (id: string) => `/hr/cases/${id}`;

function CaseStatusBadge({ data }: { data: HrCaseDto }) {
  const shown = CASE_STATUS[data.status];
  return (
    <span className="flex flex-wrap gap-1">
      <Badge tone={shown.tone}>{shown.label}</Badge>
      {data.overdue ? <Badge tone="destructive">Past the inquiry deadline</Badge> : null}
    </span>
  );
}

const caseColumns: ColumnDef<HrCaseDto>[] = [
  {
    id: "number",
    header: "Case",
    cell: ({ row }) => (
      <Link href={caseRoute(row.original.id)} className="flex min-w-28 flex-col hover:underline">
        <span className="font-mono font-medium">{row.original.number}</span>
        <span className="text-xs text-muted-foreground">{formatDate(row.original.receivedOn)}</span>
      </Link>
    ),
    meta: { label: "Case", sortField: "receivedOn", csv: (row) => row.number },
  },
  {
    id: "complainant",
    header: "Complainant",
    cell: ({ row }) => row.original.complainant.name,
    meta: { label: "Complainant", csv: (row) => row.complainant.name },
  },
  {
    id: "respondent",
    header: "Against",
    cell: ({ row }) => row.original.respondent.name ?? "—",
    meta: { label: "Against", csv: (row) => row.respondent.name ?? "" },
  },
  {
    id: "dueOn",
    header: "Inquiry due",
    cell: ({ row }) =>
      row.original.closedOn
        ? "—"
        : `${formatDate(row.original.dueOn)}${row.original.extended ? " (extended)" : ""}`,
    meta: { label: "Inquiry due", csv: (row) => row.dueOn },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <CaseStatusBadge data={row.original} />,
    meta: { label: "Status", csv: (row) => CASE_STATUS[row.status].label },
  },
];

/** HRM-19: the confidential register of harassment complaints. */
export function HrCasesList() {
  const router = useRouter();
  const screen = useListScreen<HrCaseDto>({
    screen: "hr.cases",
    path: "/hr-cases",
    queryKey: (query) => hrKeys.list("cases", query),
    sort: "-receivedOn",
    filters: { status: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Complaints"
        description="Confidential: only the committee's case handlers see this register. Each inquiry is due within 30 working days, extendable to 60."
        actions={[
          {
            label: "Record a complaint",
            icon: MessageSquarePlus,
            onSelect: () => router.push("/hr/cases/new"),
          },
        ]}
      />
      <DataTable
        {...screen.tableProps}
        columns={caseColumns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(caseRoute(row.id))}
        caption="Complaints"
        exportName="complaints"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...HR_CASE_STATUSES.map((status) => ({
                    value: status,
                    label: CASE_STATUS[status].label,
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
              <span className="font-mono font-medium">{row.number}</span>
              <CaseStatusBadge data={row} />
            </div>
            <span className="text-sm">
              {row.complainant.name}
              {row.respondent.name ? ` against ${row.respondent.name}` : ""}
            </span>
            <span className="text-sm text-muted-foreground">
              Received {formatDate(row.receivedOn)}
              {row.closedOn ? "" : ` · due ${formatDate(row.dueOn)}`}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={ShieldAlert}
            title={screen.filtered ? "No complaints match" : "No complaints"}
            description={
              screen.filtered
                ? "Try another status or clear the filter."
                : "Record a complaint when one is received, in writing or in person."
            }
          />
        }
      />
    </>
  );
}

/** HRM-19: record a complaint as received. */
export function HrCaseNew() {
  const router = useRouter();
  const mutation = useHrMutation<HrCaseDto>();
  const [id] = useState(uuidv7);
  const [receivedOn, setReceivedOn] = useState(today);
  const [complainantStaff, setComplainantStaff] = useState(true);
  const [complainant, setComplainant] = useState<EmployeeListItemDto | null>(null);
  const [complainantName, setComplainantName] = useState("");
  const [respondent, setRespondent] = useState<EmployeeListItemDto | null>(null);
  const [respondentName, setRespondentName] = useState("");
  const [summary, setSummary] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const dirty = Boolean(
    complainant || complainantName || respondent || respondentName || summary.trim(),
  );
  return (
    <>
      <PageHeader
        title="Record a complaint"
        breadcrumbs={[{ label: "Complaints", href: "/hr/cases" }, { label: "New" }]}
      />
      <FormLayout
        dirty={dirty}
        pending={mutation.isPending}
        submitLabel="Record complaint"
        onCancel={() => router.push("/hr/cases")}
        error={<FormError message={errors.form ?? null} />}
        onSubmit={(event) => {
          event.preventDefault();
          const problems: Record<string, string> = {};
          if (complainantStaff && !complainant) problems.complainant = "Choose the employee";
          if (!complainantStaff && !complainantName.trim())
            problems.complainant = "Enter the complainant's name";
          if (!summary.trim()) problems.summary = "Write what the complaint is";
          if (Object.keys(problems).length > 0) return setErrors(problems);
          setErrors({});
          mutation.mutate(
            {
              method: "post",
              path: "/hr-cases",
              body: {
                id,
                receivedOn,
                complainantEmployeeId: complainantStaff ? (complainant?.id ?? null) : null,
                complainantName: complainantStaff ? null : complainantName.trim(),
                respondentEmployeeId: respondent?.id ?? null,
                respondentName: respondent ? null : respondentName.trim() || null,
                summary: summary.trim(),
              },
            },
            {
              onSuccess: (created) => {
                toast.success(`Complaint ${created.number} recorded`);
                router.push(caseRoute(created.id));
              },
              onError: (failure) => setErrors({ form: errorMessage(failure) }),
            },
          );
        }}
      >
        <FormSection title="Who and when">
          <Field id="case-received" label="Received on" required>
            <Input
              id="case-received"
              type="date"
              value={receivedOn}
              max={today()}
              onChange={(event) => setReceivedOn(event.target.value)}
            />
          </Field>
          <label className="flex items-center gap-2 self-end text-sm md:col-span-1">
            <Switch checked={complainantStaff} onCheckedChange={setComplainantStaff} />
            The complainant is a member of staff
          </label>
          {complainantStaff ? (
            <Field id="case-complainant" label="Complainant" required error={errors.complainant}>
              <EntityPicker<EmployeeListItemDto>
                id="case-complainant"
                value={complainant}
                onChange={setComplainant}
                search={searchEmployees}
                getKey={(value) => value.id}
                renderOption={(value) => `${value.code} · ${value.name}`}
                renderValue={(value) => `${value.code} · ${value.name}`}
                placeholder="Search employees"
                queryKey={["hr", "case", "complainant-search"]}
              />
            </Field>
          ) : (
            <Field
              id="case-complainant"
              label="Complainant"
              required
              hint="A customer, a supplier's staff member or another visitor"
              error={errors.complainant}
            >
              <Input
                {...describedBy("case-complainant", errors.complainant)}
                value={complainantName}
                maxLength={120}
                onChange={(event) => setComplainantName(event.target.value)}
              />
            </Field>
          )}
          <Field id="case-respondent" label="Against (staff)" hint="If the person is on staff">
            <EntityPicker<EmployeeListItemDto>
              id="case-respondent"
              value={respondent}
              onChange={setRespondent}
              search={searchEmployees}
              getKey={(value) => value.id}
              renderOption={(value) => `${value.code} · ${value.name}`}
              renderValue={(value) => `${value.code} · ${value.name}`}
              placeholder="Search employees"
              queryKey={["hr", "case", "respondent-search"]}
            />
          </Field>
          {respondent ? null : (
            <Field id="case-respondent-name" label="Against (name)" hint="If not on staff">
              <Input
                id="case-respondent-name"
                value={respondentName}
                maxLength={120}
                onChange={(event) => setRespondentName(event.target.value)}
              />
            </Field>
          )}
        </FormSection>
        <FormSection title="The complaint">
          <Field
            id="case-summary"
            label="What happened"
            required
            error={errors.summary}
            className="md:col-span-2"
          >
            <Textarea
              {...describedBy("case-summary", errors.summary)}
              value={summary}
              maxLength={4000}
              rows={6}
              onChange={(event) => setSummary(event.target.value)}
            />
          </Field>
        </FormSection>
      </FormLayout>
    </>
  );
}

/** HRM-19: one case — what was complained of, its steps, the deadline; record the next step. */
export function HrCasePage({ id }: { id: string }) {
  const [adding, setAdding] = useState(false);
  const item = useQuery({
    queryKey: hrKeys.one("cases", id),
    queryFn: () => api.get<HrCaseDto>(`/hr-cases/${id}`),
  });
  const crumbs = [{ label: "Complaints", href: "/hr/cases" }];
  if (item.isPending || item.isError)
    return (
      <>
        <PageHeader title="Complaint" breadcrumbs={crumbs} />
        {item.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={item.error} onRetry={() => void item.refetch()} />
        )}
      </>
    );
  const data = item.data;
  const open = HR_CASE_NEXT[data.status].length > 0;
  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.number}</span>}
        breadcrumbs={[...crumbs, { label: data.number }]}
        status={<CaseStatusBadge data={data} />}
        facts={[
          { label: "Received", value: formatDate(data.receivedOn) },
          { label: "Complainant", value: data.complainant.name },
          { label: "Against", value: data.respondent.name ?? "—" },
          {
            label: data.closedOn ? "Closed" : "Inquiry due",
            value: data.closedOn
              ? formatDate(data.closedOn)
              : `${formatDate(data.dueOn)}${data.extended ? " (extended to 60 working days)" : ""}`,
          },
        ]}
        primaryAction={
          open ? (
            <Button onClick={() => setAdding(true)}>
              <Gavel aria-hidden />
              Record a step
            </Button>
          ) : undefined
        }
        tabs={[
          {
            value: "case",
            label: "Case",
            content: (
              <div className="flex max-w-3xl flex-col gap-4">
                <section aria-labelledby="case-summary-title" className="flex flex-col gap-1">
                  <h2 id="case-summary-title" className="font-semibold">
                    The complaint
                  </h2>
                  <p className="text-sm break-words whitespace-pre-line">{data.summary}</p>
                </section>
                {data.outcome ? (
                  <section aria-labelledby="case-outcome-title" className="flex flex-col gap-1">
                    <h2 id="case-outcome-title" className="font-semibold">
                      Outcome
                    </h2>
                    <p className="text-sm break-words whitespace-pre-line">{data.outcome}</p>
                  </section>
                ) : null}
                <section aria-labelledby="case-steps-title" className="flex flex-col gap-2">
                  <h2 id="case-steps-title" className="font-semibold">
                    Steps
                  </h2>
                  {data.events.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No steps recorded yet.</p>
                  ) : (
                    <ol className="flex flex-col gap-2" aria-label="Steps">
                      {data.events.map((step) => (
                        <li key={step.id} className="rounded-md border bg-card p-3 text-sm">
                          <p className="break-words whitespace-pre-line">{step.note}</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {formatDateTime(step.at)}
                            {step.by ? ` · ${step.by.name}` : ""}
                          </p>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              </div>
            ),
          },
        ]}
      />
      <SimpleDialog open={adding} onOpenChange={setAdding}>
        <CaseStepForm data={data} onDone={() => setAdding(false)} />
      </SimpleDialog>
    </>
  );
}

function CaseStepForm({ data, onDone }: { data: HrCaseDto; onDone: () => void }) {
  const mutation = useHrMutation<HrCaseDto>();
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<HrCaseStatus | "">("");
  const [outcome, setOutcome] = useState("");
  const [extend, setExtend] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const closing = status === "resolved" || status === "dismissed";
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const problems: Record<string, string> = {};
        if (!note.trim()) problems.note = "Write what was done";
        if (closing && !outcome.trim()) problems.outcome = "Record the outcome";
        if (Object.keys(problems).length > 0) return setErrors(problems);
        mutation.mutate(
          {
            method: "post",
            path: `/hr-cases/${data.id}/events`,
            body: {
              note: note.trim(),
              ...(status ? { status } : {}),
              outcome: closing ? outcome.trim() : null,
              extend,
            },
          },
          {
            onSuccess: () => {
              toast.success(
                status ? `Case ${CASE_STATUS[status].label.toLowerCase()}` : "Step recorded",
              );
              onDone();
            },
            onError: (failure) =>
              setErrors({
                form:
                  failure instanceof ApiError && failure.rule === "HR_CASE_STATE"
                    ? "The case cannot move to that status from where it is"
                    : errorMessage(failure),
              }),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Record a step in {data.number}</DialogTitle>
        <DialogDescription>
          A hearing, a statement taken, a decision. Notes are kept in the case file.
        </DialogDescription>
      </DialogHeader>
      <Field id="step-note" label="What was done" required error={errors.note}>
        <Textarea
          {...describedBy("step-note", errors.note)}
          value={note}
          maxLength={4000}
          rows={4}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <Field id="step-status" label="Move the case to" hint="Leave as it is for a note only">
        <SelectControl
          id="step-status"
          value={status}
          onChange={(value) => setStatus(value as HrCaseStatus)}
          placeholder={`Stays ${CASE_STATUS[data.status].label.toLowerCase()}`}
          noneLabel={`Stays ${CASE_STATUS[data.status].label.toLowerCase()}`}
          options={HR_CASE_NEXT[data.status].map((value) => ({
            value,
            label: CASE_STATUS[value].label,
          }))}
        />
      </Field>
      {closing ? (
        <Field id="step-outcome" label="Outcome" required error={errors.outcome}>
          <Textarea
            {...describedBy("step-outcome", errors.outcome)}
            value={outcome}
            maxLength={4000}
            onChange={(event) => setOutcome(event.target.value)}
          />
        </Field>
      ) : null}
      {!data.extended && !data.closedOn ? (
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={extend} onCheckedChange={setExtend} />
          Extend the inquiry to 60 working days (say why in the note)
        </label>
      ) : null}
      {errors.form ? <FormError message={errors.form} /> : null}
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
