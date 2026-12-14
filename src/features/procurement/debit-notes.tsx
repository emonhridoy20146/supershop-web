"use client";

import {
  paisa,
  uuidv7,
  type BusinessDto,
  type DebitNoteDto,
  type Paisa,
  type SupplierListItemDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { FileMinus2, Plus, Printer } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker, CREATE_SUPPLIER } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { PrintRoot } from "@/components/print-root";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  procurementKeys,
  searchSuppliers,
  useActiveSuppliers,
  useProcurementMutation,
} from "./api";
import { debitNoteRoute } from "./debit-note-route";

/** What a debit note settles: a claim, a rebate, or a stand-alone allowance. */
function sourceText(note: DebitNoteDto): string {
  if (note.claim) return `Claim ${note.claim.number}`;
  if (note.rebateAccrualId) return "Rebate or fee";
  return "Allowance";
}

/** SRM-04/05: every debit note raised on suppliers — rebates, claims and allowances. */
export function DebitNotesList() {
  const { can } = useSession();
  const router = useRouter();
  const suppliers = useActiveSuppliers();
  const [creating, setCreating] = useState(false);
  const screen = useListScreen<DebitNoteDto>({
    screen: "purchasing.debit-notes",
    path: "/debit-notes",
    queryKey: (query) => procurementKeys.trade("debit-notes", query),
    sort: "-businessDate",
    filters: { supplierId: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<DebitNoteDto>[] = [
    {
      id: "number",
      header: "Number",
      cell: ({ row }) => (
        <Link
          href={debitNoteRoute(row.original.id)}
          className="font-mono font-medium hover:underline"
        >
          {row.original.number}
        </Link>
      ),
      meta: { label: "Number", sortField: "number", csv: (entry) => entry.number },
    },
    {
      id: "date",
      header: "Date",
      cell: ({ row }) => formatDate(row.original.businessDate),
      meta: { label: "Date", sortField: "businessDate", csv: (entry) => entry.businessDate },
    },
    {
      id: "supplier",
      header: "Supplier",
      cell: ({ row }) => row.original.supplier.name,
      meta: { label: "Supplier", csv: (entry) => entry.supplier.name },
    },
    {
      id: "for",
      header: "For",
      cell: ({ row }) => sourceText(row.original),
      meta: { label: "For", lowPriority: true, csv: sourceText },
    },
    {
      id: "reason",
      header: "Reason",
      cell: ({ row }) => <span className="line-clamp-1">{row.original.reason}</span>,
      meta: { label: "Reason", lowPriority: true, csv: (entry) => entry.reason },
    },
    {
      id: "amount",
      header: "Amount",
      cell: ({ row }) => <Money value={paisa(row.original.amountPaisa)} />,
      meta: { label: "Amount", align: "right", csv: (entry) => entry.amountPaisa / 100 },
    },
  ];
  return (
    <>
      <PageHeader
        title="Debit notes"
        description="What suppliers owe back — rebates, fees, accepted claims and allowances — taken off what we owe them."
        primaryAction={
          can("claim.settle") ? (
            <Button onClick={() => setCreating(true)}>
              <Plus aria-hidden />
              New debit note
            </Button>
          ) : undefined
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        onOpen={(entry) => router.push(debitNoteRoute(entry.id))}
        caption="Debit notes"
        exportName="debit-notes"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search number",
            }}
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "supplierId",
                label: "Supplier",
                value: state.filters.supplierId || "any",
                options: [
                  { value: "any", label: "Any supplier" },
                  ...(suppliers.data ?? []).map((supplier) => ({
                    value: supplier.id,
                    label: supplier.name,
                  })),
                ],
                onChange: (value) => update({ supplierId: value === "any" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(entry) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{entry.number}</span>
              <Money value={paisa(entry.amountPaisa)} className="font-medium" />
            </div>
            <span className="text-sm">{entry.supplier.name}</span>
            <span className="text-sm text-muted-foreground">
              {formatDate(entry.businessDate)} · {sourceText(entry)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={FileMinus2}
            title={screen.filtered ? "No debit notes match" : "No debit notes yet"}
            description="Settling a rebate or an accepted claim raises one; a price difference or other allowance can be raised on its own."
          />
        }
      />
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          {creating ? <DebitNoteForm onDone={() => setCreating(false)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function DebitNoteForm({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const { activeBranch } = useSession();
  const mutation = useProcurementMutation<DebitNoteDto>();
  const [id] = useState(uuidv7);
  const [supplier, setSupplier] = useState<SupplierListItemDto | null>(null);
  const [amount, setAmount] = useState<Paisa | null>(null);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!supplier) return setProblem("Choose the supplier");
        if (amount === null || amount <= 0) return setProblem("Enter the amount");
        if (reason.trim() === "") return setProblem("Say what it is for");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: "/debit-notes",
            body: { id, supplierId: supplier.id, amountPaisa: amount, reason: reason.trim() },
          },
          {
            onSuccess: (note) => {
              toast.success(`Debit note ${note.number} raised`);
              onDone();
              router.push(debitNoteRoute(note.id));
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>New debit note</DialogTitle>
        <DialogDescription>
          For an allowance the supplier agreed outside a claim or rebate, such as a price
          difference. It reduces what we owe them
          {activeBranch ? `, raised at ${activeBranch.name}` : ""}.
        </DialogDescription>
      </DialogHeader>
      <Field id="debit-supplier" label="Supplier" required>
        <EntityPicker<SupplierListItemDto>
          create={CREATE_SUPPLIER}
          id="debit-supplier"
          value={supplier}
          onChange={setSupplier}
          search={searchSuppliers}
          getKey={(value) => value.id}
          renderOption={(value) => (
            <span className="flex min-w-0 flex-col">
              <span className="truncate">{value.name}</span>
              <span className="font-mono text-xs text-muted-foreground">{value.code}</span>
            </span>
          )}
          renderValue={(value) => value.name}
          placeholder="Search suppliers"
          queryKey={["procurement", "suppliers", "search"]}
        />
      </Field>
      <Field id="debit-amount" label="Amount" required>
        <MoneyInput id="debit-amount" value={amount} onChange={setAmount} />
      </Field>
      <Field id="debit-reason" label="Reason" required>
        <Textarea
          id="debit-reason"
          value={reason}
          maxLength={500}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      <FormError message={problem ?? (mutation.isError ? errorMessage(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Raise debit note
        </Button>
      </DialogFooter>
    </form>
  );
}

/** One debit note, printable to send to the supplier. */
export function DebitNotePage({ id }: { id: string }) {
  const { can, me } = useSession();
  const note = useQuery({
    queryKey: procurementKeys.tradeOne("debit-notes", id),
    queryFn: () => api.get<DebitNoteDto>(`/debit-notes/${encodeURIComponent(id)}`),
  });
  const business = useQuery({
    queryKey: ["business"],
    queryFn: () => api.get<BusinessDto>("/business"),
    enabled: can("business.view"),
  });
  const crumbs = [{ label: "Debit notes", href: "/purchasing/debit-notes" }];
  if (note.isPending || note.isError)
    return (
      <>
        <PageHeader title="Debit note" breadcrumbs={crumbs} />
        {note.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={note.error} onRetry={() => void note.refetch()} />
        )}
      </>
    );
  const data = note.data;
  const issuer = business.data;
  const facts: { label: string; value: ReactNode }[] = [
    { label: "Date", value: formatDate(data.businessDate) },
    { label: "Supplier", value: `${data.supplier.name} (${data.supplier.code})` },
    { label: "Amount", value: <Money value={paisa(data.amountPaisa)} className="font-medium" /> },
    { label: "Branch", value: `${data.branch.code} · ${data.branch.name}` },
    {
      label: "For",
      value: data.claim ? (
        <Link href={`/purchasing/claims/${data.claim.id}`} className="font-mono hover:underline">
          Claim {data.claim.number}
        </Link>
      ) : (
        sourceText(data)
      ),
    },
    { label: "Issued", value: `${formatDateTime(data.createdAt)} by ${data.createdBy.name}` },
  ];
  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.number}</span>}
        breadcrumbs={[...crumbs, { label: data.number }]}
        facts={facts.slice(0, 3)}
        primaryAction={
          <Button variant="outline" onClick={() => window.print()}>
            <Printer aria-hidden />
            Print
          </Button>
        }
        tabs={[
          {
            value: "note",
            label: "Debit note",
            content: (
              <div className="flex flex-col gap-3 text-sm">
                <dl className="grid gap-3 sm:grid-cols-2">
                  {facts.map((fact) => (
                    <div key={fact.label} className="flex flex-col gap-0.5">
                      <dt className="text-muted-foreground">{fact.label}</dt>
                      <dd>{fact.value}</dd>
                    </div>
                  ))}
                  <div className="flex flex-col gap-0.5 sm:col-span-2">
                    <dt className="text-muted-foreground">Reason</dt>
                    <dd className="whitespace-pre-line">{data.reason}</dd>
                  </div>
                </dl>
                <p className="text-muted-foreground">
                  Taken off what we owe {data.supplier.name}; it shows on their statement as a debit
                  note. A commercial debit note carries no VAT adjustment.
                </p>
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "debit_note", entityId: data.id }}
      />
      <PrintRoot page="A4" margin="14mm">
        <div className="flex flex-col gap-4 bg-paper text-[10pt] text-ink">
          <div className="flex flex-col">
            <span className="text-[13pt] font-semibold">
              {issuer?.legalName ?? issuer?.name ?? me.business.name}
            </span>
            {issuer?.address ? <span>{issuer.address}</span> : null}
            {issuer?.phone ? <span>{issuer.phone}</span> : null}
          </div>
          <h1 className="text-center text-[15pt] font-bold">Debit note</h1>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1">
            <div className="flex gap-1">
              <dt>Number:</dt>
              <dd className="font-semibold">{data.number}</dd>
            </div>
            <div className="flex gap-1">
              <dt>Date:</dt>
              <dd>{formatDate(data.businessDate)}</dd>
            </div>
            <div className="flex gap-1">
              <dt>To:</dt>
              <dd>
                {data.supplier.name} ({data.supplier.code})
              </dd>
            </div>
            <div className="flex gap-1">
              <dt>Branch:</dt>
              <dd>{data.branch.name}</dd>
            </div>
            {data.claim ? (
              <div className="flex gap-1">
                <dt>Claim:</dt>
                <dd>{data.claim.number}</dd>
              </div>
            ) : null}
          </dl>
          <p>
            We have debited your account with{" "}
            <strong>
              <Money value={paisa(data.amountPaisa)} className="text-inherit" />
            </strong>{" "}
            for the following:
          </p>
          <p className="whitespace-pre-line rounded border border-ink p-3">{data.reason}</p>
          <p>This amount is set off against our payable to you.</p>
          <div className="mt-12 flex justify-between text-[9pt]">
            <span className="border-t border-ink pt-1">Issued by {data.createdBy.name}</span>
            <span className="border-t border-ink pt-1">Received by the supplier</span>
          </div>
        </div>
      </PrintRoot>
    </>
  );
}
