"use client";

import {
  paisa,
  uuidv7,
  WARRANTY_SERVICE_STATUS_LABELS,
  WARRANTY_SERVICE_STATUSES,
  type SupplierListItemDto,
  type WarrantyCheckDto,
  type WarrantyServiceDto,
  type WarrantyServiceStatus,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, Search, Wrench } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker, CREATE_SUPPLIER } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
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
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { searchSuppliers } from "@/features/procurement/api";
import { errorMessage } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { serviceKeys, useServiceMutation, useWarrantyJob } from "./api";
import { TICKETS, WARRANTY } from "./nav";
import {
  jobBody,
  jobProblems,
  moveBody,
  moveProblems,
  normaliseSerial,
  serialProblem,
  WARRANTY_STATUS_TONES,
  warrantyMoves,
  warrantyText,
  type JobForm,
  type MoveForm,
  type WarrantyMove,
} from "./warranty-model";

/**
 * SVC-04 (D-182): warranty service for serialised goods. The desk looks a unit up by its serial
 * number, takes it in (free under warranty, at an agreed charge after), sends it to the supplier,
 * and hands it back repaired, replaced or rejected; the customer is told at each step.
 */

export function WarrantyStatusBadge({ status }: { status: WarrantyServiceStatus }) {
  return (
    <Badge tone={WARRANTY_STATUS_TONES[status]}>{WARRANTY_SERVICE_STATUS_LABELS[status]}</Badge>
  );
}

function CoverBadge({ underWarranty }: { underWarranty: boolean }) {
  return underWarranty ? (
    <Badge tone="success">Under warranty</Badge>
  ) : (
    <Badge tone="warning">Out of warranty</Badge>
  );
}

const unitText = (job: Pick<WarrantyServiceDto, "variant" | "serial">) =>
  `${job.variant.name} · ${job.serial.serialNo}`;

// List and unit check ---------------------------------------------------------------------------

const columns: ColumnDef<WarrantyServiceDto>[] = [
  {
    id: "number",
    header: "Job",
    cell: ({ row }) => <span className="font-mono whitespace-nowrap">{row.original.number}</span>,
    meta: { label: "Job", sortField: "number", csv: (job) => job.number },
  },
  {
    id: "unit",
    header: "Unit",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span className="font-medium">{row.original.variant.name}</span>
        <span className="font-mono text-xs text-muted-foreground">
          {row.original.serial.serialNo}
        </span>
      </span>
    ),
    meta: { label: "Unit", csv: unitText },
  },
  {
    id: "customer",
    header: "Customer",
    cell: ({ row }) => row.original.customer?.name ?? "—",
    meta: { label: "Customer", lowPriority: true, csv: (job) => job.customer?.name ?? "" },
  },
  {
    id: "cover",
    header: "Cover",
    cell: ({ row }) => <CoverBadge underWarranty={row.original.underWarranty} />,
    meta: {
      label: "Cover",
      csv: (job) => (job.underWarranty ? "Under warranty" : "Out of warranty"),
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <WarrantyStatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (job) => WARRANTY_SERVICE_STATUS_LABELS[job.status] },
  },
  {
    id: "expectedBy",
    header: "Expected back",
    cell: ({ row }) => (row.original.expectedBy ? formatDate(row.original.expectedBy) : "—"),
    meta: { label: "Expected back", lowPriority: true, csv: (job) => job.expectedBy ?? "" },
  },
  {
    id: "createdAt",
    header: "Taken in",
    cell: ({ row }) => formatDateTime(row.original.createdAt),
    meta: { label: "Taken in", sortField: "createdAt", csv: (job) => job.createdAt },
  },
];

function TakeInButton() {
  const { can } = useSession();
  if (!can("ticket.manage")) return null;
  return (
    <Button asChild>
      <Link href={`${WARRANTY}/new`}>
        <Plus aria-hidden />
        Take in a unit
      </Link>
    </Button>
  );
}

export function WarrantyJobsList() {
  const router = useRouter();
  const { me } = useSession();
  const screen = useListScreen<WarrantyServiceDto>({
    screen: "service.warranty",
    path: "/warranty-services",
    queryKey: (query) => [...serviceKeys.warranty, "list", query],
    sort: "-createdAt",
    filters: { status: "active", branchId: "" },
  });
  const { state, update } = screen;
  const add = <TakeInButton />;
  return (
    <>
      <PageHeader
        title="Warranty service"
        description="Serialised units taken in for repair or replacement: what is in the shop, what is with the supplier, and what is ready to hand back."
        primaryAction={add}
      />
      <UnitCheck />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(job) => job.id}
        onOpen={(job) => router.push(`${WARRANTY}/${job.id}`)}
        caption="Warranty jobs"
        exportName="warranty-jobs"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search job, serial or customer",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "active", label: "Not handed back yet" },
                  { value: "", label: "Any status" },
                  ...WARRANTY_SERVICE_STATUSES.map((status) => ({
                    value: status,
                    label: WARRANTY_SERVICE_STATUS_LABELS[status],
                  })),
                ],
                onChange: (status) => update({ status }),
              },
              ...(me.branches.length > 1
                ? [
                    {
                      key: "branchId",
                      label: "Branch",
                      value: state.filters.branchId ?? "",
                      options: [
                        { value: "", label: "Every branch" },
                        ...me.branches.map((branch) => ({ value: branch.id, label: branch.name })),
                      ],
                      onChange: (branchId: string) => update({ branchId }),
                    },
                  ]
                : []),
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(job) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono">{job.number}</span>
              <WarrantyStatusBadge status={job.status} />
            </div>
            <span>{unitText(job)}</span>
            <span className="text-sm text-muted-foreground">{job.customer?.name ?? ""}</span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Wrench}
            title={screen.filtered ? "No jobs match" : "No units in for service"}
            description={
              screen.filtered
                ? "Try another status or clear the filters."
                : "Look a unit up by its serial number and take it in."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
    </>
  );
}

/** Look a unit up by serial number before taking it in (SVC-04). */
function UnitCheck() {
  const [text, setText] = useState("");
  const [serial, setSerial] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const check = useUnitCheck(serial);
  return (
    <Card className="mb-4">
      <CardHeader>
        <CardTitle>Check a unit</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const found = serialProblem(text);
            setProblem(found);
            if (!found) setSerial(normaliseSerial(text));
          }}
        >
          <Field id="check-serial" label="Serial number" error={problem ?? undefined}>
            <Input
              id="check-serial"
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          </Field>
          <Button type="submit" variant="outline">
            <Search aria-hidden />
            Check
          </Button>
        </form>
        {serial ? <UnitResults query={check} serial={serial} /> : null}
      </CardContent>
    </Card>
  );
}

function useUnitCheck(serial: string) {
  return useQuery({
    queryKey: [...serviceKeys.warranty, "check", serial],
    queryFn: () =>
      api.get<WarrantyCheckDto[]>("/warranty-services/check", { query: { serialNo: serial } }),
    enabled: serial !== "",
  });
}

function UnitResults({
  query,
  serial,
  onPick,
}: {
  query: ReturnType<typeof useUnitCheck>;
  serial: string;
  onPick?: (unit: WarrantyCheckDto) => void;
}) {
  const { can } = useSession();
  if (query.isPending) return <p className="text-sm text-muted-foreground">Looking it up…</p>;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (query.data.length === 0)
    return (
      <Alert tone="warning" title={`No unit with serial ${serial}`}>
        Check the number on the unit and on the receipt.
      </Alert>
    );
  return (
    <ul className="flex flex-col gap-2" aria-label="Units found">
      {query.data.map((unit) => (
        <li
          key={unit.serial.id}
          className="flex flex-wrap items-start justify-between gap-3 rounded-md border p-3"
        >
          <span className="flex flex-col gap-0.5">
            <span className="font-medium">{unit.variant.name}</span>
            <span className="font-mono text-xs text-muted-foreground">
              {unit.serial.serialNo} · {unit.variant.sku}
            </span>
            <span className="text-sm">
              {unit.soldOn ? `Sold on ${formatDate(unit.soldOn)}` : "Not sold"}
              {unit.sale ? ` · receipt ${unit.sale.number}` : ""}
              {unit.customer ? ` · ${unit.customer.name}` : ""}
            </span>
            <span className="flex flex-wrap items-center gap-2 text-sm">
              <CoverBadge underWarranty={unit.underWarranty} />
              {warrantyText(unit)}
            </span>
          </span>
          {unit.openJob ? (
            <Link href={`${WARRANTY}/${unit.openJob.id}`} className="text-sm hover:underline">
              In for service: {unit.openJob.number}
            </Link>
          ) : null}
          {!unit.openJob && onPick ? (
            <Button type="button" variant="outline" onClick={() => onPick(unit)}>
              Choose
            </Button>
          ) : null}
          {!unit.openJob && !onPick && can("ticket.manage") ? (
            <Button asChild variant="outline">
              <Link href={`${WARRANTY}/new?serialNo=${encodeURIComponent(unit.serial.serialNo)}`}>
                Take in
              </Link>
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

// Take in ---------------------------------------------------------------------------------------

export function WarrantyJobNew() {
  const params = useSearchParams();
  const ticketId = params.get("ticketId");
  const serialNo = params.get("serialNo") ?? "";
  return (
    <>
      <PageHeader
        title="Take in a unit"
        breadcrumbs={[{ label: "Warranty service", href: WARRANTY }, { label: "Take in" }]}
      />
      <TakeInForm ticketId={ticketId} initialSerial={serialNo} />
    </>
  );
}

function TakeInForm({
  ticketId,
  initialSerial,
}: {
  ticketId: string | null;
  initialSerial: string;
}) {
  const router = useRouter();
  const { activeBranch, me } = useSession();
  const mutation = useServiceMutation<WarrantyServiceDto>();
  const [id, setId] = useState(uuidv7);
  const [text, setText] = useState(initialSerial);
  const [serial, setSerial] = useState(initialSerial ? normaliseSerial(initialSerial) : "");
  const [serialError, setSerialError] = useState<string | null>(null);
  const [unit, setUnit] = useState<WarrantyCheckDto | null>(null);
  const [branchId, setBranchId] = useState(activeBranch?.id ?? me.branches[0]?.id ?? "");
  const [form, setForm] = useState<JobForm>({
    fault: "",
    accessories: "",
    chargePaisa: null,
    expectedBy: "",
  });
  const [tried, setTried] = useState(false);
  const [touched, setTouched] = useState(false);
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const check = useUnitCheck(serial);
  const problems = jobProblems(form, unit);
  const shown = (key: string) => (tried ? problems[key] : undefined);
  const set = (patch: Partial<JobForm>) => {
    setTouched(true);
    setForm((current) => ({ ...current, ...patch }));
  };
  const lookUp = () => {
    const problem = serialProblem(text);
    setSerialError(problem);
    if (problem) return;
    setUnit(null);
    setSerial(normaliseSerial(text));
  };
  const submit = () => {
    setTried(true);
    if (Object.keys(problems).length > 0 || !unit || !branchId) {
      setFormError("Check the fields marked in red.");
      return;
    }
    setFormError(null);
    mutation.mutate(
      {
        method: "post",
        path: "/warranty-services",
        body: jobBody(id, branchId, unit, ticketId, form),
      },
      {
        onSuccess: (job) => {
          setSaved(true);
          toast.success(`Job ${job.number}: ${unitText(job)} taken in`);
          router.push(`${WARRANTY}/${job.id}`);
        },
        onError: (error) => {
          setId(uuidv7());
          setFormError(errorMessage(error));
        },
      },
    );
  };
  return (
    <FormLayout
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      dirty={touched && !saved}
      pending={mutation.isPending}
      submitLabel="Take in"
      onCancel={() => router.push(ticketId ? `${TICKETS}/${ticketId}` : WARRANTY)}
      error={<FormError message={formError} />}
    >
      <FormSection title="The unit" description="Find it by the serial number on the unit.">
        <div className="flex flex-col gap-3 md:col-span-2">
          <div className="flex flex-wrap items-end gap-2">
            <Field
              id="job-serial"
              label="Serial number"
              required
              error={serialError ?? shown("serial")}
            >
              <Input
                id="job-serial"
                value={text}
                onChange={(event) => setText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  lookUp();
                }}
              />
            </Field>
            <Button type="button" variant="outline" onClick={lookUp}>
              <Search aria-hidden />
              Find
            </Button>
          </div>
          {unit ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
              <span className="flex flex-col gap-0.5">
                <span className="font-medium">{unit.variant.name}</span>
                <span className="font-mono text-xs text-muted-foreground">
                  {unit.serial.serialNo}
                </span>
                <span className="flex flex-wrap items-center gap-2 text-sm">
                  <CoverBadge underWarranty={unit.underWarranty} />
                  {warrantyText(unit)}
                  {unit.customer ? ` · ${unit.customer.name}` : ""}
                </span>
              </span>
              <Button type="button" variant="ghost" onClick={() => setUnit(null)}>
                Choose another
              </Button>
            </div>
          ) : null}
          {serial && !unit ? (
            <UnitResults
              query={check}
              serial={serial}
              onPick={(picked) => {
                setTouched(true);
                setUnit(picked);
              }}
            />
          ) : null}
        </div>
      </FormSection>
      <FormSection title="The fault">
        {me.branches.length > 1 ? (
          <Field id="job-branch" label="Branch" required>
            <SelectControl
              id="job-branch"
              value={branchId}
              onChange={(next) => {
                setTouched(true);
                setBranchId(next);
              }}
              options={me.branches.map((branch) => ({ value: branch.id, label: branch.name }))}
              placeholder="Choose the branch"
            />
          </Field>
        ) : null}
        <Field id="job-expected" label="Expected back" hint="When the customer can collect it.">
          <Input
            id="job-expected"
            type="date"
            value={form.expectedBy}
            onChange={(event) => set({ expectedBy: event.target.value })}
          />
        </Field>
        <Field
          id="job-fault"
          label="Fault"
          required
          error={shown("fault")}
          className="md:col-span-2"
        >
          <Textarea
            id="job-fault"
            rows={3}
            value={form.fault}
            onChange={(event) => set({ fault: event.target.value })}
          />
        </Field>
        <Field
          id="job-accessories"
          label="Came in with"
          hint="Box, charger, remote and so on — handed back with the unit."
          className="md:col-span-2"
        >
          <Input
            id="job-accessories"
            value={form.accessories}
            onChange={(event) => set({ accessories: event.target.value })}
          />
        </Field>
        {unit && !unit.underWarranty ? (
          <Field
            id="job-charge"
            label="Service charge"
            hint="Out of warranty: the agreed charge, collected through a sale."
          >
            <MoneyInput
              id="job-charge"
              value={form.chargePaisa === null ? null : paisa(form.chargePaisa)}
              onChange={(chargePaisa) => set({ chargePaisa })}
            />
          </Field>
        ) : null}
      </FormSection>
    </FormLayout>
  );
}

// Job page --------------------------------------------------------------------------------------

export function WarrantyJobPage({ id }: { id: string }) {
  const query = useWarrantyJob(id);
  if (!query.data)
    return (
      <>
        <PageHeader
          title="Warranty job"
          breadcrumbs={[{ label: "Warranty service", href: WARRANTY }]}
        />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <WarrantyJobDocument job={query.data} />;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

function WarrantyJobDocument({ job }: { job: WarrantyServiceDto }) {
  const { can } = useSession();
  const [moving, setMoving] = useState<WarrantyMove | null>(null);
  const moves = can("ticket.manage") ? warrantyMoves(job.status) : [];
  const [primary, ...others] = moves;
  return (
    <>
      <DocumentPage
        title={`Warranty job ${job.number}`}
        breadcrumbs={[{ label: "Warranty service", href: WARRANTY }, { label: job.number }]}
        status={
          <>
            <WarrantyStatusBadge status={job.status} />
            <CoverBadge underWarranty={job.underWarranty} />
          </>
        }
        facts={[
          { label: "Unit", value: unitText(job) },
          { label: "Customer", value: job.customer?.name ?? "—" },
          ...(job.expectedBy
            ? [{ label: "Expected back", value: formatDate(job.expectedBy) }]
            : []),
        ]}
        primaryAction={
          primary ? <Button onClick={() => setMoving(primary)}>{primary.label}</Button> : undefined
        }
        actions={others.map((move) => ({
          label: move.label,
          destructive: move.to === "rejected",
          onSelect: () => setMoving(move),
        }))}
        tabs={[
          {
            value: "details",
            label: "Details",
            content: (
              <Card>
                <CardContent className="pt-6">
                  <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <Fact label="Product">
                      {job.variant.name}{" "}
                      <span className="font-mono text-xs text-muted-foreground">
                        {job.variant.sku}
                      </span>
                    </Fact>
                    <Fact label="Serial number">
                      <span className="font-mono">{job.serial.serialNo}</span>
                    </Fact>
                    <Fact label="Warranty">{warrantyText(job)}</Fact>
                    <Fact label="Branch">{job.branch.name}</Fact>
                    <Fact label="Ticket">
                      {job.ticket ? (
                        <Link
                          href={`${TICKETS}/${job.ticket.id}`}
                          className="font-mono hover:underline"
                        >
                          {job.ticket.number}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </Fact>
                    <Fact label="Service charge">
                      <Money value={paisa(job.chargePaisa)} />
                    </Fact>
                    <Fact label="Supplier">{job.supplier?.name ?? "—"}</Fact>
                    <Fact label="Replacement serial">
                      {job.replacementSerialNo ? (
                        <span className="font-mono">{job.replacementSerialNo}</span>
                      ) : (
                        "—"
                      )}
                    </Fact>
                    <Fact label="Came in with">{job.accessories ?? "Nothing noted"}</Fact>
                    <div className="sm:col-span-2 lg:col-span-3">
                      <Fact label="Fault">
                        <span className="whitespace-pre-line">{job.fault}</span>
                      </Fact>
                    </div>
                  </dl>
                </CardContent>
              </Card>
            ),
          },
          {
            value: "history",
            label: `History (${job.events.length})`,
            content: (
              <ol className="flex flex-col gap-2" aria-label="History">
                {job.events.map((event) => (
                  <li
                    key={`${event.status}-${event.at}`}
                    className="flex flex-col gap-1 rounded-md border p-3"
                  >
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <WarrantyStatusBadge status={event.status} />
                      <span className="text-xs text-muted-foreground">
                        {event.by.name} · {formatDateTime(event.at)}
                      </span>
                    </span>
                    {event.note ? (
                      <p className="text-sm whitespace-pre-line">{event.note}</p>
                    ) : null}
                  </li>
                ))}
              </ol>
            ),
          },
        ]}
        timeline={{ entityType: "warranty_service", entityId: job.id }}
      />
      <Dialog open={moving !== null} onOpenChange={(open) => (open ? null : setMoving(null))}>
        <DialogContent>
          {moving ? <MoveFormView job={job} move={moving} onDone={() => setMoving(null)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function MoveFormView({
  job,
  move,
  onDone,
}: {
  job: WarrantyServiceDto;
  move: WarrantyMove;
  onDone: () => void;
}) {
  const mutation = useServiceMutation<WarrantyServiceDto>();
  const [form, setForm] = useState<MoveForm>({
    to: move.to,
    note: "",
    supplier: null,
    replacementSerialNo: "",
    notifyCustomer: true,
  });
  const [supplier, setSupplier] = useState<SupplierListItemDto | null>(null);
  const [tried, setTried] = useState(false);
  const problems = moveProblems(form);
  const shown = (key: string) => (tried ? problems[key] : undefined);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length > 0) return;
        mutation.mutate(
          { method: "post", path: `/warranty-services/${job.id}/status`, body: moveBody(form) },
          {
            onSuccess: () => {
              toast.success(`Job ${job.number}: ${WARRANTY_SERVICE_STATUS_LABELS[move.to]}`);
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {move.label}: {job.number}
        </DialogTitle>
        <DialogDescription>{unitText(job)}</DialogDescription>
      </DialogHeader>
      {move.to === "sent_to_supplier" ? (
        <Field
          id="move-supplier"
          label="Supplier"
          hint="Leave empty for the supplier the unit was bought from."
        >
          <EntityPicker<SupplierListItemDto>
            create={CREATE_SUPPLIER}
            id="move-supplier"
            value={supplier}
            onChange={(picked) => {
              setSupplier(picked);
              setForm((current) => ({
                ...current,
                supplier: picked ? { id: picked.id, label: picked.name } : null,
              }));
            }}
            search={searchSuppliers}
            getKey={(supplier) => supplier.id}
            renderOption={(supplier) => supplier.name}
            renderValue={(supplier) => supplier.name}
            placeholder="Search suppliers"
            queryKey={["suppliers", "pick"]}
          />
        </Field>
      ) : null}
      {move.to === "replaced" ? (
        <Field
          id="move-replacement"
          label="Serial number of the new unit"
          required
          error={shown("replacementSerialNo")}
        >
          <Input
            id="move-replacement"
            value={form.replacementSerialNo}
            onChange={(event) =>
              setForm((current) => ({ ...current, replacementSerialNo: event.target.value }))
            }
          />
        </Field>
      ) : null}
      <Field id="move-note" label="Note">
        <Textarea
          id="move-note"
          rows={2}
          value={form.note}
          onChange={(event) => setForm((current) => ({ ...current, note: event.target.value }))}
        />
      </Field>
      <SwitchRow
        id="move-notify"
        label="Tell the customer by SMS"
        checked={form.notifyCustomer}
        onCheckedChange={(notifyCustomer) => setForm((current) => ({ ...current, notifyCustomer }))}
      />
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button
          type="submit"
          variant={move.to === "rejected" ? "destructive" : "default"}
          disabled={mutation.isPending}
        >
          {move.label}
        </Button>
      </DialogFooter>
    </form>
  );
}
