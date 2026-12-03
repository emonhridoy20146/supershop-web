"use client";

import {
  paisa,
  parsePercentBp,
  uuidv7,
  formatPercentBp,
  type LeaseDto,
  type LeaseRunResultDto,
  type LeaseTaxRowDto,
  type Paisa,
  type SupplierListItemDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { CalendarCheck, FileSpreadsheet, Plus, Scale, Store } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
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
import { SectionTabs } from "@/components/section-tabs";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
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
import { searchSuppliers } from "@/features/procurement/api";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { monthLabel, monthOf, previousMonth } from "./assets-model";
import { detailedError, financeKeys, useFinanceMutation } from "./common";
import {
  financeToday,
  fiscalYearLabel,
  fiscalYearOf,
  leaseEndOn,
  leasePreview,
  leaseTaxTotals,
} from "./leases-model";

const route = (id: string) => `/accounting/leases/${id}`;

export function LeasesNav() {
  return (
    <SectionTabs
      label="Leases"
      tabs={[
        {
          href: "/accounting/leases",
          label: "Leases",
          icon: Store,
          match: (pathname) => !pathname.startsWith("/accounting/leases/tax"),
        },
        { href: "/accounting/leases/tax", label: "Tax reconciliation", icon: Scale },
      ]}
    />
  );
}

function LeaseStatusBadge({ status }: { status: LeaseDto["status"] }) {
  return status === "active" ? (
    <Badge tone="success">Active</Badge>
  ) : (
    <Badge tone="neutral">Ended</Badge>
  );
}

const columns: ColumnDef<LeaseDto>[] = [
  {
    id: "code",
    header: "Lease",
    cell: ({ row }) => (
      <Link href={route(row.original.id)} className="flex min-w-40 flex-col hover:underline">
        <span className="font-mono font-medium">{row.original.code}</span>
        <span className="text-xs text-muted-foreground">{row.original.description}</span>
      </Link>
    ),
    meta: { label: "Lease", sortField: "code", csv: (lease) => lease.code },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => row.original.branch.code,
    meta: { label: "Branch", csv: (lease) => lease.branch.code },
  },
  {
    id: "landlord",
    header: "Landlord",
    cell: ({ row }) => row.original.landlord.name,
    meta: { label: "Landlord", lowPriority: true, csv: (lease) => lease.landlord.name },
  },
  {
    id: "term",
    header: "Term",
    cell: ({ row }) => (
      <span className="whitespace-nowrap tabular-nums">
        {formatDate(row.original.startOn)} – {formatDate(row.original.endOn)}
      </span>
    ),
    meta: { label: "Term", sortField: "startOn", lowPriority: true, csv: (lease) => lease.startOn },
  },
  {
    id: "rent",
    header: "Monthly rent",
    cell: ({ row }) => <Money value={paisa(row.original.monthlyRentPaisa)} />,
    meta: { label: "Monthly rent", align: "right", csv: (lease) => lease.monthlyRentPaisa / 100 },
  },
  {
    id: "liability",
    header: "Liability",
    cell: ({ row }) => <Money value={paisa(row.original.liabilityPaisa)} />,
    meta: { label: "Liability", align: "right", csv: (lease) => lease.liabilityPaisa / 100 },
  },
  {
    id: "booked",
    header: "Booked",
    cell: ({ row }) => `${row.original.monthsBooked} of ${row.original.termMonths}`,
    meta: {
      label: "Booked",
      align: "right",
      lowPriority: true,
      csv: (lease) => lease.monthsBooked,
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <LeaseStatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (lease) => lease.status },
  },
];

/** FIN-13: shop and warehouse leases on the books under IFRS 16. */
export function LeasesList() {
  const router = useRouter();
  const { can, me } = useSession();
  const [running, setRunning] = useState(false);
  const screen = useListScreen<LeaseDto>({
    screen: "accounting.leases",
    path: "/leases",
    queryKey: (query) => financeKeys.list("leases", query),
    sort: "code",
    filters: { branchId: "", status: "" },
  });
  const { state, update } = screen;
  const add = can("asset.manage") ? (
    <Button asChild>
      <Link href="/accounting/leases/new">
        <Plus aria-hidden />
        New lease
      </Link>
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Leases"
        description="Each shop or warehouse lease is a right-of-use asset and a lease liability at the present value of its rent; each month books depreciation, interest and the rent owed to the landlord."
        primaryAction={add}
        actions={
          can("asset.manage")
            ? [{ label: "Book a month", icon: CalendarCheck, onSelect: () => setRunning(true) }]
            : []
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(lease) => lease.id}
        onOpen={(lease) => router.push(route(lease.id))}
        caption="Leases"
        exportName="leases"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "branchId",
                label: "Branch",
                value: state.filters.branchId ?? "",
                options: [
                  { value: "", label: "Every branch" },
                  ...(me?.branches ?? []).map((branch) => ({
                    value: branch.id,
                    label: `${branch.code} · ${branch.name}`,
                  })),
                ],
                onChange: (branchId) => update({ branchId }),
              },
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Active or ended" },
                  { value: "active", label: "Active" },
                  { value: "ended", label: "Ended" },
                ],
                onChange: (status) => update({ status }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(lease) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{lease.code}</span>
              <LeaseStatusBadge status={lease.status} />
            </div>
            <span className="text-sm">{lease.description}</span>
            <span className="flex flex-wrap justify-between gap-x-2 text-sm text-muted-foreground">
              <span>
                {lease.branch.code} · {lease.monthsBooked} of {lease.termMonths} months
              </span>
              <Money value={paisa(lease.monthlyRentPaisa)} className="text-foreground" />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Store}
            title={screen.filtered ? "No leases match" : "No leases yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Record each rented shop and warehouse to book its right-of-use asset and liability."
            }
            action={
              screen.filtered ? (
                <Button variant="outline" onClick={screen.clearFilters}>
                  Clear filters
                </Button>
              ) : (
                add
              )
            }
          />
        }
      />
      <Dialog open={running} onOpenChange={setRunning}>
        <DialogContent>
          {running ? <RunForm onDone={() => setRunning(false)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function RunForm({ initial, onDone }: { initial?: string; onDone: () => void }) {
  const mutation = useFinanceMutation<LeaseRunResultDto>();
  const [today] = useState(financeToday);
  const thisMonth = monthOf(today);
  const [month, setMonth] = useState(initial ?? previousMonth(thisMonth));
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate(
          { method: "post", path: "/leases/run", body: { month } },
          {
            onSuccess: (result) => {
              toast.success(
                `${monthLabel(month)}: ${result.booked.length} lease${result.booked.length === 1 ? "" : "s"} booked`,
              );
              // A lease with an earlier month still open is left for later, not booked out of order.
              if (result.skipped.length > 0)
                toast.warning(
                  `Not booked: ${result.skipped
                    .map(
                      (entry) =>
                        `${entry.code} (book ${monthLabel(entry.firstUnbookedMonth)} first)`,
                    )
                    .join(", ")}`,
                  { duration: 15_000 },
                );
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Book a month of leases</DialogTitle>
        <DialogDescription>
          Every active lease you can see books the month at its end: right-of-use depreciation,
          interest on the liability and the rent owed to the landlord. Months go in order.
        </DialogDescription>
      </DialogHeader>
      <Field id="lease-run-month" label="Month" required>
        <Input
          id="lease-run-month"
          type="month"
          value={month}
          max={thisMonth}
          onChange={(event) => setMonth(event.target.value || previousMonth(thisMonth))}
        />
      </Field>
      <FormError message={mutation.isError ? detailedError(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {mutation.isPending ? "Booking…" : "Book"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** FIN-13: a new lease, with what it books shown before it is saved. */
export function LeaseNew() {
  const router = useRouter();
  const { me, activeBranch } = useSession();
  const mutation = useFinanceMutation<LeaseDto>();
  const [id] = useState(uuidv7);
  const [today] = useState(financeToday);
  const [code, setCode] = useState("");
  const [description, setDescription] = useState("");
  const [branchId, setBranchId] = useState(activeBranch?.id ?? "");
  const [landlord, setLandlord] = useState<SupplierListItemDto | null>(null);
  const [startOn, setStartOn] = useState(today);
  const [term, setTerm] = useState("");
  const [rent, setRent] = useState<Paisa | null>(null);
  const [rate, setRate] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const termMonths = /^\d+$/.test(term.trim()) ? Number(term.trim()) : null;
  let rateBp: number | null = null;
  try {
    rateBp = rate.trim() === "" ? null : parsePercentBp(rate);
  } catch {
    rateBp = null;
  }
  const preview = leasePreview({ monthlyRentPaisa: rent, termMonths, discountRateBp: rateBp });
  const dirty = code !== "" || description !== "" || landlord !== null || rent !== null;
  return (
    <>
      <PageHeader
        title="New lease"
        breadcrumbs={[{ label: "Leases", href: "/accounting/leases" }, { label: "New" }]}
      />
      <FormLayout
        dirty={dirty}
        pending={mutation.isPending}
        submitLabel="Save lease"
        onCancel={() => router.push("/accounting/leases")}
        error={<FormError message={problem} />}
        onSubmit={(event) => {
          event.preventDefault();
          if (code.trim() === "") return setProblem("Enter a code for the lease");
          if (description.trim() === "") return setProblem("Describe the premises");
          if (!branchId) return setProblem("Choose the branch");
          if (!landlord) return setProblem("Choose the landlord (a supplier)");
          if (termMonths === null || termMonths < 2 || termMonths > 360)
            return setProblem("The term is 2 to 360 months");
          if (rent === null || rent <= 0) return setProblem("Enter the monthly rent");
          if (rateBp === null || rateBp > 5_000)
            return setProblem("Enter the discount rate, 0 to 50 %");
          setProblem(null);
          mutation.mutate(
            {
              method: "post",
              path: "/leases",
              body: {
                id,
                code: code.trim(),
                description: description.trim(),
                branchId,
                landlordId: landlord.id,
                startOn,
                termMonths,
                monthlyRentPaisa: rent,
                discountRateBp: rateBp,
                note: note.trim() || null,
              },
            },
            {
              onSuccess: (lease) => {
                toast.success(`Lease ${lease.code} saved`);
                router.push(route(lease.id));
              },
              onError: (failure) => setProblem(detailedError(failure)),
            },
          );
        }}
      >
        <FormSection title="Premises">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="lease-code" label="Code" required hint="e.g. L-RAJ-01">
              <Input
                id="lease-code"
                value={code}
                maxLength={20}
                className="font-mono"
                onChange={(event) => setCode(event.target.value)}
              />
            </Field>
            <Field id="lease-branch" label="Branch" required>
              <SelectControl
                id="lease-branch"
                value={branchId}
                onChange={setBranchId}
                placeholder="Branch"
                options={(me?.branches ?? []).map((branch) => ({
                  value: branch.id,
                  label: `${branch.code} · ${branch.name}`,
                }))}
              />
            </Field>
          </div>
          <Field id="lease-description" label="Premises" required hint="What is rented and where">
            <Input
              id="lease-description"
              value={description}
              maxLength={200}
              onChange={(event) => setDescription(event.target.value)}
            />
          </Field>
          <Field
            id="lease-landlord"
            label="Landlord"
            required
            hint="Kept as a supplier, for the rent, VDS on house rent and TDS."
          >
            <EntityPicker<SupplierListItemDto>
              id="lease-landlord"
              value={landlord}
              onChange={setLandlord}
              search={searchSuppliers}
              getKey={(supplier) => supplier.id}
              renderOption={(supplier) => (
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{supplier.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">{supplier.code}</span>
                </span>
              )}
              renderValue={(supplier) => `${supplier.code} · ${supplier.name}`}
              placeholder="Search supplier"
              queryKey={["leases", "landlord-search"]}
            />
          </Field>
        </FormSection>
        <FormSection
          title="Terms"
          description="Rent is paid at the end of each month; the discount rate is the business's borrowing rate."
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="lease-start" label="Starts on" required>
              <Input
                id="lease-start"
                type="date"
                value={startOn}
                onChange={(event) => setStartOn(event.target.value || today)}
              />
            </Field>
            <Field
              id="lease-term"
              label="Term (months)"
              required
              hint={termMonths ? `Ends ${formatDate(leaseEndOn(startOn, termMonths))}` : undefined}
            >
              <Input
                id="lease-term"
                inputMode="numeric"
                value={term}
                onChange={(event) => setTerm(event.target.value)}
              />
            </Field>
            <Field id="lease-rent" label="Monthly rent" required>
              <MoneyInput id="lease-rent" value={rent} onChange={setRent} />
            </Field>
            <Field id="lease-rate" label="Discount rate (% a year)" required hint="e.g. 12">
              <Input
                id="lease-rate"
                inputMode="decimal"
                value={rate}
                onChange={(event) => setRate(event.target.value)}
              />
            </Field>
          </div>
          <Field id="lease-note" label="Note" hint="Optional">
            <Textarea
              id="lease-note"
              rows={2}
              maxLength={500}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
          {preview ? (
            <section aria-label="What the lease books" className="rounded-md border p-3 text-sm">
              <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
                <dt className="text-muted-foreground">Right-of-use asset and lease liability</dt>
                <dd className="text-right font-semibold">
                  <Money value={preview.presentValuePaisa} />
                </dd>
                <dt className="text-muted-foreground">Rent over the term</dt>
                <dd className="text-right">
                  <Money value={preview.totalRentPaisa} />
                </dd>
                <dt className="text-muted-foreground">First month: interest · depreciation</dt>
                <dd className="text-right">
                  <Money value={paisa(preview.rows[0]?.interestPaisa ?? 0)} /> ·{" "}
                  <Money value={paisa(preview.rows[0]?.depreciationPaisa ?? 0)} />
                </dd>
              </dl>
            </section>
          ) : null}
        </FormSection>
      </FormLayout>
    </>
  );
}

/** One lease: its balances and month-by-month schedule. */
export function LeasePage({ id }: { id: string }) {
  const { can } = useSession();
  const [running, setRunning] = useState(false);
  const lease = useQuery({
    queryKey: financeKeys.one("leases", id),
    queryFn: () => api.get<LeaseDto>(`/leases/${id}`),
  });
  const crumbs = [{ label: "Leases", href: "/accounting/leases" }];
  if (lease.isPending || lease.isError)
    return (
      <>
        <PageHeader title="Lease" breadcrumbs={crumbs} />
        {lease.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={lease.error} onRetry={() => void lease.refetch()} />
        )}
      </>
    );
  const data = lease.data;
  const schedule = data.schedule ?? [];
  const next = schedule.find((row) => !row.booked);
  return (
    <>
      <DocumentPage
        title={
          <span>
            <span className="font-mono">{data.code}</span> · {data.description}
          </span>
        }
        breadcrumbs={[...crumbs, { label: data.code }]}
        status={<LeaseStatusBadge status={data.status} />}
        facts={[
          { label: "Branch", value: `${data.branch.code} · ${data.branch.name}` },
          {
            label: "Landlord",
            value: (
              <Link href={`/suppliers/${data.landlord.id}`} className="hover:underline">
                {data.landlord.name}
              </Link>
            ),
          },
          { label: "Term", value: `${formatDate(data.startOn)} – ${formatDate(data.endOn)}` },
          { label: "Monthly rent", value: <Money value={paisa(data.monthlyRentPaisa)} /> },
          { label: "Discount rate", value: `${formatPercentBp(data.discountRateBp)}%` },
          { label: "Present value", value: <Money value={paisa(data.presentValuePaisa)} /> },
          { label: "Liability now", value: <Money value={paisa(data.liabilityPaisa)} /> },
          {
            label: "Right-of-use, net",
            value: <Money value={paisa(data.rightOfUseNetPaisa)} />,
          },
        ]}
        primaryAction={
          next && data.status === "active" && can("asset.manage") ? (
            <Button onClick={() => setRunning(true)}>
              <CalendarCheck aria-hidden />
              Book {monthLabel(next.month)}
            </Button>
          ) : undefined
        }
        tabs={[
          {
            value: "schedule",
            label: `Schedule (${data.monthsBooked}/${data.termMonths})`,
            content: (
              <div className="flex flex-col gap-3">
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <caption className="sr-only">Lease schedule</caption>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>Month</TableHead>
                        <TableHead className="text-right">Opening</TableHead>
                        <TableHead className="text-right">Interest</TableHead>
                        <TableHead className="text-right">Rent</TableHead>
                        <TableHead className="text-right">Closing</TableHead>
                        <TableHead className="text-right">Depreciation</TableHead>
                        <TableHead>Booked</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {schedule.map((row) => (
                        <TableRow key={row.monthNo}>
                          <TableCell className="whitespace-nowrap">
                            {monthLabel(row.month)}
                          </TableCell>
                          <TableCell className="text-right">
                            <Money value={paisa(row.openingPaisa)} />
                          </TableCell>
                          <TableCell className="text-right">
                            <Money value={paisa(row.interestPaisa)} />
                          </TableCell>
                          <TableCell className="text-right">
                            <Money value={paisa(row.rentPaisa)} />
                          </TableCell>
                          <TableCell className="text-right">
                            <Money value={paisa(row.closingPaisa)} />
                          </TableCell>
                          <TableCell className="text-right">
                            <Money value={paisa(row.depreciationPaisa)} />
                          </TableCell>
                          <TableCell>
                            {row.booked ? (
                              <Badge tone="success">Booked</Badge>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                {data.note ? (
                  <p className="text-sm text-muted-foreground">Note: {data.note}</p>
                ) : null}
                <p className="text-sm text-muted-foreground">
                  Recorded {formatDateTime(data.createdAt)}
                  {data.createdBy ? ` by ${data.createdBy.name}` : ""}. Rent is paid to the landlord
                  as a supplier payment, with VDS and TDS withheld by the rules.
                </p>
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "lease", entityId: data.id }}
      />
      <Dialog open={running} onOpenChange={setRunning}>
        <DialogContent>
          {running && next ? (
            <RunForm initial={next.month} onDone={() => setRunning(false)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** FIN-13: tax deducts the rent paid, the books the depreciation and interest; the difference by year. */
export function LeaseTaxScreen() {
  const [today] = useState(financeToday);
  const current = fiscalYearOf(today);
  const [year, setYear] = useState(current);
  const rows = useQuery({
    queryKey: financeKeys.list("lease-tax", { year }),
    queryFn: () => api.get<LeaseTaxRowDto[]>("/leases/tax", { query: { fiscalYearStart: year } }),
  });
  const totals = leaseTaxTotals(rows.data ?? []);
  return (
    <>
      <PageHeader
        title="Lease tax reconciliation"
        description="Income tax deducts the rent actually paid, not the lease's depreciation and interest; add the difference back in the tax computation."
      />
      <div className="mb-4 max-w-xs">
        <Field id="lease-tax-year" label="Tax year">
          <SelectControl
            id="lease-tax-year"
            value={String(year)}
            onChange={(value) => setYear(Number(value))}
            placeholder="Tax year"
            options={[0, 1, 2, 3, 4].map((back) => ({
              value: String(current - back),
              label: fiscalYearLabel(current - back),
            }))}
          />
        </Field>
      </div>
      {rows.isPending ? (
        <PageSkeleton rows={3} />
      ) : rows.isError ? (
        <ErrorState error={rows.error} onRetry={() => void rows.refetch()} />
      ) : rows.data.length === 0 ? (
        <EmptyState
          icon={FileSpreadsheet}
          title={`Nothing booked in ${fiscalYearLabel(year)}`}
          description="Book lease months to see their book expense against the rent."
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <caption className="sr-only">Lease tax reconciliation</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Lease</TableHead>
                <TableHead className="text-right">Depreciation</TableHead>
                <TableHead className="text-right">Interest</TableHead>
                <TableHead className="text-right">Book expense</TableHead>
                <TableHead className="text-right">Rent (deductible)</TableHead>
                <TableHead className="text-right">Difference</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.data.map((row) => (
                <TableRow key={row.lease.id}>
                  <TableCell>
                    <Link
                      href={route(row.lease.id)}
                      className="flex min-w-36 flex-col hover:underline"
                    >
                      <span className="font-mono font-medium">{row.lease.code}</span>
                      <span className="text-xs text-muted-foreground">{row.lease.description}</span>
                    </Link>
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={paisa(row.depreciationPaisa)} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={paisa(row.interestPaisa)} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={paisa(row.bookExpensePaisa)} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={paisa(row.rentPaisa)} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={paisa(row.differencePaisa)} />
                  </TableCell>
                </TableRow>
              ))}
              <TableRow className="border-t-2 font-semibold hover:bg-transparent">
                <TableCell className="font-semibold">Total</TableCell>
                <TableCell className="text-right">
                  <Money value={totals.depreciationPaisa} />
                </TableCell>
                <TableCell className="text-right">
                  <Money value={totals.interestPaisa} />
                </TableCell>
                <TableCell className="text-right">
                  <Money value={totals.bookExpensePaisa} />
                </TableCell>
                <TableCell className="text-right">
                  <Money value={totals.rentPaisa} />
                </TableCell>
                <TableCell className="text-right font-semibold">
                  <Money value={totals.differencePaisa} />
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
