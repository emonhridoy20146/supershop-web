"use client";

import {
  businessDateOf,
  DRUG_CLASS_LABELS,
  DRUG_CLASSES,
  formatQty,
  milliQty,
  PRESCRIPTION_STATUSES,
  uuidv7,
  type CustomerDto,
  type DispenseEntryDto,
  type FileDto,
  type PharmacyStatusDto,
  type PrescriptionDto,
  type SettingDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { BookOpenCheck, ClipboardPlus, FileSignature, Pill, XCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { PageHeader } from "@/components/page-header";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { Fact, FileLinks, ScansField } from "@/features/compliance/registers";
import { LineItemsEditor } from "@/features/inventory/line-items";
import { errorMessage, useAllBranches } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { api, ApiError, type ListResult } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { queryKeys } from "@/lib/query";
import {
  DISPENSE_KIND,
  DRUG_CLASS_SHORT,
  emptyPrescriptionForm,
  PRESCRIPTION_STATUS,
  prescriptionBody,
  prescriptionProblems,
  validityText,
  type PrescriptionForm,
} from "./model";

export const pharmacyKeys = {
  all: ["pharmacy"] as const,
  status: (branchId: string) => ["pharmacy", "status", branchId] as const,
  list: (kind: string, query: object) => ["pharmacy", kind, query] as const,
  prescription: (id: string) => ["pharmacy", "prescription", id] as const,
};

/** Every pharmacy write refreshes the module and the audit trail. */
export function usePharmacyMutation<T = unknown>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { path: string; body: unknown }) => api.post<T>(input.path, input.body),
    onSuccess: () =>
      Promise.all(
        [pharmacyKeys.all, ["audit"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

/** Medicine names shown in a list row before "+N". */
const SUMMARY_NAMES = 2;
/** Customers offered by the picker at a time. */
const CUSTOMER_SEARCH_SIZE = 20;
const SETTINGS_STALE_MS = 60_000;
/** The API keeps at most this many copies of a prescription. */
const MAX_PRESCRIPTION_FILES = 5;
/** Register rows shown on one prescription (a prescription has at most 30 items). */
const PRESCRIPTION_REGISTER_ROWS = 100;
/** A field error on an item, e.g. "items.2.qtyMilli" → 2; "patientName" does not match. */
const ITEM_PATH = /^items\.(\d+)/;

const prescriptionRoute = (id: string) => `/pharmacy/prescriptions/${id}`;
const qtyText = (milli: number) => formatQty(milliQty(milli));

/** 7.X1: the pharmacy section — prescriptions and the dispensing register. */
export function PharmacyNav() {
  const tabs: SectionTab[] = [
    {
      href: "/pharmacy",
      label: "Prescriptions",
      icon: FileSignature,
      match: (pathname) =>
        pathname === "/pharmacy" || pathname.startsWith("/pharmacy/prescriptions"),
    },
    { href: "/pharmacy/register", label: "Dispensing register", icon: BookOpenCheck },
  ];
  return <SectionTabs label="Pharmacy" tabs={tabs} />;
}

export function usePharmacyStatus(branchId: string | null) {
  return useQuery({
    queryKey: pharmacyKeys.status(branchId ?? ""),
    queryFn: () =>
      api.get<PharmacyStatusDto>("/pharmacy/status", { query: { branchId: branchId ?? "" } }),
    enabled: branchId !== null,
  });
}

/** D-161: whether the acting branch may sell medicines today, and what to do when it may not. */
export function PharmacyStatusNotice() {
  const { activeBranch, can } = useSession();
  const status = usePharmacyStatus(activeBranch?.id ?? null);
  if (!activeBranch || status.isPending) return null;
  if (status.isError)
    return (
      <Alert tone="warning" title="The pharmacy status could not be read">
        {errorMessage(status.error)}
      </Alert>
    );
  const data = status.data;
  if (data.canSell)
    return (
      <Alert tone="success" title={`${data.branch.code} sells medicines`}>
        Drug licence <span className="font-mono">{data.licence?.number ?? "—"}</span>
        {data.licence?.expiresOn
          ? `, in force until ${formatDate(data.licence.expiresOn)}.`
          : ", with no expiry date."}
      </Alert>
    );
  return (
    <Alert tone="warning" title={`${data.branch.code} cannot sell medicines`}>
      <span>{data.reason ?? "The pharmacy module is off at this branch."}</span>
      <span className="flex flex-wrap gap-x-4 gap-y-1">
        {!data.enabled && can("settings.update") ? (
          <Link href="/settings/rules" className="underline underline-offset-2">
            Switch the pharmacy counter on
          </Link>
        ) : null}
        {data.licence === null && can("compliance.manage") ? (
          <Link href="/compliance/licences/new" className="underline underline-offset-2">
            Record the drug licence
          </Link>
        ) : null}
      </span>
    </Alert>
  );
}

function StatusBadge({ status }: { status: PrescriptionDto["status"] }) {
  const shown = PRESCRIPTION_STATUS[status];
  return <Badge tone={shown.tone}>{shown.label}</Badge>;
}

export function DrugClassBadge({ drugClass }: { drugClass: DispenseEntryDto["drugClass"] }) {
  const shown = DRUG_CLASS_SHORT[drugClass];
  return (
    <Badge tone={shown.tone} title={DRUG_CLASS_LABELS[drugClass]}>
      {shown.label}
    </Badge>
  );
}

function itemsSummary(row: PrescriptionDto): string {
  const names = row.items.map((item) => item.variant.name);
  return names.length > SUMMARY_NAMES
    ? `${names.slice(0, SUMMARY_NAMES).join(", ")} +${names.length - SUMMARY_NAMES}`
    : names.join(", ");
}

const prescriptionColumns: ColumnDef<PrescriptionDto>[] = [
  {
    id: "patient",
    header: "Patient",
    cell: ({ row }) => (
      <Link
        href={prescriptionRoute(row.original.id)}
        className="flex min-w-36 flex-col hover:underline"
      >
        <span className="font-medium">{row.original.patientName}</span>
        <span className="text-xs text-muted-foreground">
          {row.original.customer ? row.original.customer.name : "No customer account"}
          {row.original.patientAge === null ? "" : ` · ${row.original.patientAge} y`}
        </span>
      </Link>
    ),
    meta: { label: "Patient", csv: (row) => row.patientName },
  },
  {
    id: "prescriber",
    header: "Doctor",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span>{row.original.prescriberName}</span>
        <span className="font-mono text-xs text-muted-foreground">
          {row.original.prescriberRegNo}
        </span>
      </span>
    ),
    meta: {
      label: "Doctor",
      csv: (row) => `${row.prescriberName} (${row.prescriberRegNo})`,
    },
  },
  {
    id: "items",
    header: "Medicines",
    cell: ({ row }) => <span className="text-sm">{itemsSummary(row.original)}</span>,
    meta: { label: "Medicines", lowPriority: true, csv: (row) => itemsSummary(row) },
  },
  {
    id: "issuedOn",
    header: "Dated",
    cell: ({ row }) => formatDate(row.original.issuedOn),
    meta: { label: "Dated", sortField: "issuedOn", csv: (row) => row.issuedOn },
  },
  {
    id: "validUntil",
    header: "Validity",
    cell: ({ row }) => validityText(row.original.validUntil, row.original.status, formatDate),
    meta: { label: "Validity", lowPriority: true, csv: (row) => row.validUntil },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => row.original.branch.code,
    meta: { label: "Branch", lowPriority: true, csv: (row) => row.branch.code },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (row) => PRESCRIPTION_STATUS[row.status].label },
  },
];

function branchOptions(
  branches: readonly { id: string; code: string; name: string }[] | undefined,
  any: string,
) {
  return [
    { value: "", label: any },
    ...(branches ?? []).map((branch) => ({
      value: branch.id,
      label: `${branch.code} · ${branch.name}`,
    })),
  ];
}

/** 7.X1: prescriptions recorded by pharmacists, with what is left to dispense on each. */
export function PrescriptionsList() {
  const router = useRouter();
  const { can } = useSession();
  const branches = useAllBranches("active");
  const screen = useListScreen<PrescriptionDto>({
    screen: "pharmacy.prescriptions",
    path: "/pharmacy/prescriptions",
    queryKey: (query) => pharmacyKeys.list("prescriptions", query),
    sort: "-recordedAt",
    filters: { status: "", branchId: "", from: "", to: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Prescriptions"
        description="Prescription-only and controlled medicines are sold against a prescription recorded here by a pharmacist. Each sale takes from what is left on it."
        actions={
          can("pharmacy.dispense")
            ? [
                {
                  label: "Record a prescription",
                  icon: ClipboardPlus,
                  onSelect: () => router.push("/pharmacy/prescriptions/new"),
                },
              ]
            : []
        }
      />
      <PharmacyStatusNotice />
      <DataTable
        {...screen.tableProps}
        columns={prescriptionColumns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(prescriptionRoute(row.id))}
        caption="Prescriptions"
        exportName="prescriptions"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Patient, doctor or BMDC no.",
            }}
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...PRESCRIPTION_STATUSES.map((value) => ({
                    value,
                    label: PRESCRIPTION_STATUS[value].label,
                  })),
                ],
                onChange: (status) => update({ status }),
              },
              {
                key: "branchId",
                label: "Branch",
                value: state.filters.branchId ?? "",
                options: branchOptions(branches.data, "Every branch"),
                onChange: (branchId) => update({ branchId }),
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
              <span className="font-medium">{row.patientName}</span>
              <StatusBadge status={row.status} />
            </div>
            <span className="text-sm">
              {row.prescriberName} · <span className="font-mono">{row.prescriberRegNo}</span>
            </span>
            <span className="text-sm">{itemsSummary(row)}</span>
            <span className="text-sm text-muted-foreground">
              {formatDate(row.issuedOn)} · {validityText(row.validUntil, row.status, formatDate)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={FileSignature}
            title={screen.filtered ? "No prescriptions match" : "No prescriptions recorded"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "A pharmacist records the doctor's prescription before prescription-only medicines are sold."
            }
          />
        }
      />
    </>
  );
}

const searchCustomers = async (q: string) =>
  (
    await api.list<CustomerDto>("/customers", {
      query: { q, status: "active", pageSize: CUSTOMER_SEARCH_SIZE },
    })
  ).data;

/** `pharmacy.prescriptionValidDays`, when the user may read the settings. */
function usePrescriptionValidDays(): number | null {
  const { can } = useSession();
  const settings = useQuery({
    queryKey: queryKeys.settings(),
    queryFn: () => api.get<SettingDto[]>("/settings"),
    enabled: can("settings.view"),
    staleTime: SETTINGS_STALE_MS,
  });
  const setting = settings.data?.find((entry) => entry.key === "pharmacy.prescriptionValidDays");
  return typeof setting?.value === "number" ? setting.value : null;
}

/** 7.X1 (D-161): a pharmacist records a doctor's prescription at the acting branch. */
export function PrescriptionNew() {
  const router = useRouter();
  const { activeBranch } = useSession();
  const validDays = usePrescriptionValidDays();
  const mutation = usePharmacyMutation<PrescriptionDto>();
  const [today] = useState(() => businessDateOf(new Date()));
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<PrescriptionForm>(() => emptyPrescriptionForm(today));
  const [customer, setCustomer] = useState<CustomerDto | null>(null);
  const [files, setFiles] = useState<FileDto[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (patch: Partial<PrescriptionForm>, ...cleared: string[]) => {
    setForm((current) => ({ ...current, ...patch }));
    if (cleared.length > 0)
      setErrors((current) =>
        Object.fromEntries(Object.entries(current).filter(([key]) => !cleared.includes(key))),
      );
  };
  const crumbs = [{ label: "Prescriptions", href: "/pharmacy" }, { label: "New" }];
  if (!activeBranch)
    return (
      <>
        <PageHeader title="Record a prescription" breadcrumbs={crumbs} />
        <Alert tone="warning" title="Choose a branch first">
          A prescription is recorded at the branch that dispenses it. Pick the branch in the top
          bar.
        </Alert>
      </>
    );
  const text = (
    key: "patientName" | "patientAge" | "prescriberName" | "prescriberRegNo" | "issuedOn" | "note",
  ) => ({
    ...describedBy(`rx-${key}`, errors[key] || undefined),
    value: form[key],
    onChange: (event: { target: { value: string } }) => set({ [key]: event.target.value }, key),
  });
  return (
    <>
      <PageHeader title="Record a prescription" breadcrumbs={crumbs} />
      <FormLayout
        dirty={Boolean(form.patientName || form.prescriberName || form.lines.length > 0)}
        pending={mutation.isPending}
        submitLabel="Record prescription"
        onCancel={() => router.push("/pharmacy")}
        error={<FormError message={errors.form || null} />}
        onSubmit={(event) => {
          event.preventDefault();
          const problems = prescriptionProblems(form, today, validDays);
          if (Object.keys(problems).length > 0) return setErrors(problems);
          setErrors({});
          mutation.mutate(
            {
              path: "/pharmacy/prescriptions",
              body: prescriptionBody(
                id,
                activeBranch.id,
                customer?.id ?? null,
                files.map((file) => file.id),
                form,
              ),
            },
            {
              onSuccess: (created) => {
                toast.success(`Prescription for ${created.patientName} recorded`);
                router.push(prescriptionRoute(created.id));
              },
              onError: (failure) => {
                const fields = failure instanceof ApiError ? fieldErrorsOf(failure, form) : {};
                setErrors(
                  Object.keys(fields).length > 0 ? fields : { form: errorMessage(failure) },
                );
              },
            },
          );
        }}
      >
        <FormSection
          title="Patient"
          description={`Recorded at ${activeBranch.code} · ${activeBranch.name}. Link the customer account when the patient has one, so the counter finds the prescription by customer.`}
        >
          <Field
            id="rx-patientName"
            label="Patient name"
            required
            error={errors.patientName || undefined}
          >
            <Input {...text("patientName")} maxLength={120} autoComplete="off" />
          </Field>
          <Field id="rx-patientAge" label="Age (years)" error={errors.patientAge || undefined}>
            <Input
              {...text("patientAge")}
              inputMode="numeric"
              autoComplete="off"
              className="tabular-nums"
            />
          </Field>
          <Field id="rx-customer" label="Customer account" hint="Optional.">
            <EntityPicker<CustomerDto>
              id="rx-customer"
              value={customer}
              onChange={(value) => {
                setCustomer(value);
                if (value && !form.patientName) set({ patientName: value.name }, "patientName");
              }}
              search={searchCustomers}
              getKey={(value) => value.id}
              renderOption={(value) => (
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{value.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">{value.code}</span>
                </span>
              )}
              renderValue={(value) => value.name}
              placeholder="Search by name, phone or code"
              queryKey={["customers", "search"]}
            />
          </Field>
        </FormSection>
        <FormSection title="Prescriber">
          <Field
            id="rx-prescriberName"
            label="Doctor"
            required
            error={errors.prescriberName || undefined}
          >
            <Input {...text("prescriberName")} maxLength={120} autoComplete="off" />
          </Field>
          <Field
            id="rx-prescriberRegNo"
            label="BMDC registration no."
            required
            error={errors.prescriberRegNo || undefined}
          >
            <Input
              {...text("prescriberRegNo")}
              maxLength={40}
              autoComplete="off"
              className="font-mono"
            />
          </Field>
          <Field
            id="rx-issuedOn"
            label="Date on the prescription"
            required
            hint={
              validDays === null
                ? undefined
                : `Medicines can be dispensed against it for ${validDays} days.`
            }
            error={errors.issuedOn || undefined}
          >
            <Input {...text("issuedOn")} type="date" max={today} />
          </Field>
        </FormSection>
        <FormSection
          title="Medicines prescribed"
          description="The quantity the doctor prescribed of each, in the unit it is sold in. Sales take from it until nothing is left."
        >
          <div className="md:col-span-2">
            <LineItemsEditor
              id="rx-items"
              label="Medicines"
              lines={form.lines}
              onChange={(lines) => set({ lines }, "lines")}
              errors={errors}
              onError={(key, message) => setErrors((current) => ({ ...current, [key]: message }))}
            />
          </div>
        </FormSection>
        <FormSection title="Copy and note">
          <ScansField
            files={files}
            onChange={(next) => setFiles(next.slice(0, MAX_PRESCRIPTION_FILES))}
          />
          <Field id="rx-note" label="Note" className="md:col-span-2">
            <Textarea {...text("note")} maxLength={500} />
          </Field>
        </FormSection>
      </FormLayout>
    </>
  );
}

/** 7.X1: one prescription — what was prescribed, dispensed and is left; cancel it before use. */
export function PrescriptionPage({ id }: { id: string }) {
  const { can } = useSession();
  const [cancelling, setCancelling] = useState(false);
  const mutation = usePharmacyMutation();
  const item = useQuery({
    queryKey: pharmacyKeys.prescription(id),
    queryFn: () => api.get<PrescriptionDto>(`/pharmacy/prescriptions/${id}`),
  });
  const register = useQuery({
    queryKey: pharmacyKeys.list("register", { prescriptionId: id }),
    queryFn: () =>
      api.list<DispenseEntryDto>("/pharmacy/register", {
        query: { prescriptionId: id, pageSize: PRESCRIPTION_REGISTER_ROWS },
      }),
  });
  const crumbs = [{ label: "Prescriptions", href: "/pharmacy" }];
  if (item.isPending || item.isError)
    return (
      <>
        <PageHeader title="Prescription" breadcrumbs={crumbs} />
        {item.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={item.error} onRetry={() => void item.refetch()} />
        )}
      </>
    );
  const data = item.data;
  const untouched = data.items.every((entry) => entry.dispensedMilli === 0);
  const cancellable = can("pharmacy.dispense") && data.status !== "cancelled" && untouched;
  return (
    <>
      <DocumentPage
        title={`Prescription · ${data.patientName}`}
        breadcrumbs={[...crumbs, { label: data.patientName }]}
        status={<StatusBadge status={data.status} />}
        facts={[
          { label: "Doctor", value: `${data.prescriberName} (${data.prescriberRegNo})` },
          { label: "Dated", value: formatDate(data.issuedOn) },
          { label: "Validity", value: validityText(data.validUntil, data.status, formatDate) },
          { label: "Branch", value: data.branch.code },
        ]}
        actions={
          cancellable
            ? [
                {
                  label: "Cancel this prescription",
                  icon: XCircle,
                  destructive: true,
                  onSelect: () => setCancelling(true),
                },
              ]
            : []
        }
        tabs={[
          {
            value: "medicines",
            label: "Medicines",
            content: (
              <div className="flex flex-col gap-4">
                {data.status === "cancelled" ? (
                  <Alert tone="info" title="Cancelled">
                    {data.cancelReason ?? "No reason given."}
                    {data.cancelledAt ? ` (${formatDateTime(data.cancelledAt)})` : ""}
                  </Alert>
                ) : null}
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <caption className="sr-only">Medicines prescribed</caption>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>Medicine</TableHead>
                        <TableHead>Class</TableHead>
                        <TableHead className="text-right">Prescribed</TableHead>
                        <TableHead className="text-right">Dispensed</TableHead>
                        <TableHead className="text-right">Left</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.items.map((entry) => (
                        <TableRow key={entry.variant.id}>
                          <TableCell>
                            <span className="flex min-w-40 flex-col">
                              <span className="font-medium">{entry.variant.name}</span>
                              <span className="text-xs text-muted-foreground">
                                <span className="font-mono">{entry.variant.sku}</span>
                                {entry.drug
                                  ? ` · ${[entry.drug.genericName, entry.drug.strength, entry.drug.dosageForm].filter(Boolean).join(" ")}`
                                  : ""}
                              </span>
                            </span>
                          </TableCell>
                          <TableCell>
                            {entry.drug ? <DrugClassBadge drugClass={entry.drug.drugClass} /> : "—"}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {qtyText(entry.prescribedMilli)}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {qtyText(entry.dispensedMilli)}
                          </TableCell>
                          <TableCell className="text-right font-medium tabular-nums">
                            {qtyText(entry.remainingMilli)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <dl className="grid max-w-2xl gap-x-6 gap-y-3 rounded-lg border bg-card p-4 text-sm sm:grid-cols-2">
                  <Fact label="Patient">
                    {data.patientName}
                    {data.patientAge === null ? "" : `, ${data.patientAge} years`}
                  </Fact>
                  <Fact label="Customer account">
                    {data.customer ? (
                      <Link
                        href={`/customers/${data.customer.id}`}
                        className="underline underline-offset-2"
                      >
                        {data.customer.name}
                      </Link>
                    ) : (
                      "None"
                    )}
                  </Fact>
                  <Fact label="Recorded by">
                    {data.recordedBy.name}, {formatDateTime(data.recordedAt)}
                  </Fact>
                  <Fact label="Last day to dispense">{formatDate(data.validUntil)}</Fact>
                </dl>
                <FileLinks fileIds={data.fileIds} />
                {data.note ? <p className="text-sm">{data.note}</p> : null}
              </div>
            ),
          },
          {
            value: "register",
            label: "Dispensed",
            content: <PrescriptionRegister register={register} />,
          },
        ]}
        timeline={{ entityType: "prescription", entityId: data.id }}
      />
      <ConfirmDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title="Cancel this prescription?"
        description="Only a prescription nothing was sold against can be cancelled, e.g. one recorded by mistake. Say why."
        confirmLabel="Cancel prescription"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            { path: `/pharmacy/prescriptions/${data.id}/cancel`, body: { reason } },
            {
              onSuccess: () => {
                toast.success("Prescription cancelled");
                setCancelling(false);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
    </>
  );
}

/** API field errors keyed as the form shows them (`qty-<variantId>` for an item's quantity). */
function fieldErrorsOf(failure: ApiError, form: PrescriptionForm): Record<string, string> {
  return failure.fieldErrors.reduce<Record<string, string>>((fields, issue) => {
    const match = ITEM_PATH.exec(issue.path);
    const line = match ? form.lines[Number(match[1])] : undefined;
    const key = line ? `qty-${line.key}` : issue.path;
    return key in fields ? fields : { ...fields, [key]: issue.message };
  }, {});
}

function PrescriptionRegister({
  register,
}: {
  register: UseQueryResult<ListResult<DispenseEntryDto>>;
}) {
  if (register.isPending) return <PageSkeleton />;
  if (register.isError)
    return <ErrorState error={register.error} onRetry={() => void register.refetch()} />;
  if (register.data.data.length === 0)
    return (
      <EmptyState
        icon={Pill}
        title="Nothing dispensed yet"
        description="Sales and returns against this prescription are listed here."
      />
    );
  return <RegisterTable rows={register.data.data} caption="Dispensed on this prescription" />;
}

function RegisterTable({ rows, caption }: { rows: readonly DispenseEntryDto[]; caption: string }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <caption className="sr-only">{caption}</caption>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>When</TableHead>
            <TableHead>Medicine</TableHead>
            <TableHead className="text-right">Quantity</TableHead>
            <TableHead>Bill</TableHead>
            <TableHead>By</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell className="whitespace-nowrap">{formatDateTime(row.dispensedAt)}</TableCell>
              <TableCell>
                <span className="flex min-w-36 flex-col">
                  <span>{row.variant.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">{row.variant.sku}</span>
                </span>
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {DISPENSE_KIND[row.kind]} {qtyText(Math.abs(row.qtyMilli))}
              </TableCell>
              <TableCell>
                <SaleLink entry={row} />
              </TableCell>
              <TableCell>{row.dispensedBy.name}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function SaleLink({ entry }: { entry: DispenseEntryDto }) {
  return (
    <Link
      href={entry.saleReturnId ? `/sales/returns/${entry.saleReturnId}` : `/sales/${entry.sale.id}`}
      className="font-mono underline underline-offset-2"
    >
      {entry.sale.invoiceNo}
    </Link>
  );
}

const registerColumns: ColumnDef<DispenseEntryDto>[] = [
  {
    id: "dispensedAt",
    header: "When",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">{formatDateTime(row.original.dispensedAt)}</span>
    ),
    meta: { label: "When", sortField: "dispensedAt", csv: (row) => row.dispensedAt },
  },
  {
    id: "medicine",
    header: "Medicine",
    cell: ({ row }) => (
      <span className="flex min-w-36 flex-col">
        <span className="font-medium">{row.original.variant.name}</span>
        <span className="font-mono text-xs text-muted-foreground">{row.original.variant.sku}</span>
      </span>
    ),
    meta: { label: "Medicine", csv: (row) => `${row.variant.sku} ${row.variant.name}` },
  },
  {
    id: "drugClass",
    header: "Class",
    cell: ({ row }) => <DrugClassBadge drugClass={row.original.drugClass} />,
    meta: { label: "Class", csv: (row) => DRUG_CLASS_LABELS[row.drugClass] },
  },
  {
    id: "qty",
    header: "Quantity",
    cell: ({ row }) => (
      <span className="tabular-nums">
        {DISPENSE_KIND[row.original.kind]} {qtyText(Math.abs(row.original.qtyMilli))}
      </span>
    ),
    meta: { label: "Quantity", align: "right", csv: (row) => qtyText(row.qtyMilli) },
  },
  {
    id: "prescription",
    header: "Prescription",
    cell: ({ row }) =>
      row.original.prescription ? (
        <Link
          href={prescriptionRoute(row.original.prescription.id)}
          className="flex min-w-32 flex-col hover:underline"
        >
          <span>{row.original.prescription.patientName}</span>
          <span className="text-xs text-muted-foreground">
            {row.original.prescription.prescriberName} ·{" "}
            <span className="font-mono">{row.original.prescription.prescriberRegNo}</span>
          </span>
        </Link>
      ) : (
        <span className="text-muted-foreground">Over the counter</span>
      ),
    meta: {
      label: "Prescription",
      csv: (row) =>
        row.prescription
          ? `${row.prescription.patientName} / ${row.prescription.prescriberName} (${row.prescription.prescriberRegNo})`
          : "",
    },
  },
  {
    id: "sale",
    header: "Bill",
    cell: ({ row }) => <SaleLink entry={row.original} />,
    meta: { label: "Bill", csv: (row) => row.sale.invoiceNo },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => row.original.branch.code,
    meta: { label: "Branch", lowPriority: true, csv: (row) => row.branch.code },
  },
  {
    id: "dispensedBy",
    header: "By",
    cell: ({ row }) => row.original.dispensedBy.name,
    meta: { label: "By", lowPriority: true, csv: (row) => row.dispensedBy.name },
  },
];

/** 7.X1 (D-161): the dispensing register — every sale and return of prescription-only medicines. */
export function DispenseRegister() {
  const branches = useAllBranches("active");
  const screen = useListScreen<DispenseEntryDto>({
    screen: "pharmacy.register",
    path: "/pharmacy/register",
    queryKey: (query) => pharmacyKeys.list("register", query),
    sort: "-dispensedAt",
    filters: { drugClass: "", branchId: "", from: "", to: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Dispensing register"
        description="Every sale and return of prescription-only and controlled medicines, with the prescription it was dispensed against. Kept for the drug inspector; entries are never changed."
      />
      <DataTable
        {...screen.tableProps}
        columns={registerColumns}
        getRowId={(row) => row.id}
        caption="Dispensing register"
        exportName="dispensing-register"
        toolbar={
          <FilterBar
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "drugClass",
                label: "Class",
                value: state.filters.drugClass ?? "",
                options: [
                  { value: "", label: "Any class" },
                  ...DRUG_CLASSES.map((value) => ({ value, label: DRUG_CLASS_LABELS[value] })),
                ],
                onChange: (drugClass) => update({ drugClass }),
              },
              {
                key: "branchId",
                label: "Branch",
                value: state.filters.branchId ?? "",
                options: branchOptions(branches.data, "Every branch"),
                onChange: (branchId) => update({ branchId }),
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
              <span className="font-medium">{row.variant.name}</span>
              <DrugClassBadge drugClass={row.drugClass} />
            </div>
            <span className="text-sm tabular-nums">
              {DISPENSE_KIND[row.kind]} {qtyText(Math.abs(row.qtyMilli))} · <SaleLink entry={row} />
            </span>
            <span className="text-sm text-muted-foreground">
              {row.prescription ? `${row.prescription.patientName} · ` : ""}
              {formatDateTime(row.dispensedAt)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={BookOpenCheck}
            title={screen.filtered ? "No entries match" : "Nothing dispensed yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Sales of prescription-only and controlled medicines are written here as they happen."
            }
          />
        }
      />
    </>
  );
}
