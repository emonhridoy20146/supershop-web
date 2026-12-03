"use client";

import {
  addPaisa,
  paisa,
  uuidv7,
  type BusinessDto,
  type VatNoteCandidateDto,
  type VatNoteDto,
  type VatNoteKind,
  type VatNoteSource,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { FilePlus2, FileText, Printer } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { PrintRoot } from "@/components/print-root";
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
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { rateLabel, useVatMutation, vatKeys } from "./api";

export const NOTE_KIND_LABELS: Readonly<Record<VatNoteKind, string>> = {
  credit: "Credit note",
  debit: "Debit note",
};

/** The Mushak form a note follows. */
export const NOTE_FORM: Readonly<Record<VatNoteKind, string>> = {
  credit: "Mushak 6.7",
  debit: "Mushak 6.8",
};

/** The page of the document a note is for: a return, or a supplier's price claim (D-159). */
export function noteSourceHref(note: Pick<VatNoteDto, "sourceType" | "sourceId">): string {
  return note.sourceType === "sale_return"
    ? `/sales/returns/${note.sourceId}`
    : note.sourceType === "supplier_claim"
      ? `/purchasing/claims/${note.sourceId}`
      : `/purchasing/returns/${note.sourceId}`;
}

const SOURCE_WORDS: Readonly<Record<VatNoteSource, { one: string; empty: string }>> = {
  sale_return: { one: "Return", empty: "Every return has its note" },
  purchase_return: { one: "Return", empty: "Every return has its note" },
  supplier_claim: { one: "Claim", empty: "Every settled price claim has its note" },
};

function KindBadge({ kind }: { kind: VatNoteKind }) {
  return <Badge tone={kind === "credit" ? "info" : "warning"}>{NOTE_KIND_LABELS[kind]}</Badge>;
}

const columns: ColumnDef<VatNoteDto>[] = [
  {
    id: "number",
    header: "Number",
    cell: ({ row }) => <span className="font-mono whitespace-nowrap">{row.original.number}</span>,
    meta: { label: "Number", csv: (note) => note.number },
  },
  {
    id: "kind",
    header: "Kind",
    cell: ({ row }) => <KindBadge kind={row.original.kind} />,
    meta: { label: "Kind", csv: (note) => note.kind },
  },
  {
    id: "date",
    header: "Date",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">{formatDate(row.original.businessDate)}</span>
    ),
    meta: { label: "Date", sortField: "businessDate", csv: (note) => note.businessDate },
  },
  {
    id: "return",
    header: "For return",
    cell: ({ row }) => <span className="font-mono">{row.original.sourceNumber ?? "—"}</span>,
    meta: { label: "For return", csv: (note) => note.sourceNumber ?? "" },
  },
  {
    id: "party",
    header: "Buyer or supplier",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span>{row.original.partyName ?? "—"}</span>
        {row.original.partyBin ? (
          <span className="font-mono text-xs text-muted-foreground">
            BIN {row.original.partyBin}
          </span>
        ) : null}
      </span>
    ),
    meta: {
      label: "Buyer or supplier",
      lowPriority: true,
      csv: (note) => `${note.partyName ?? ""}${note.partyBin ? ` BIN ${note.partyBin}` : ""}`,
    },
  },
  {
    id: "vat",
    header: "VAT",
    cell: ({ row }) => <Money value={paisa(row.original.vatPaisa)} />,
    meta: { label: "VAT", align: "right", csv: (note) => note.vatPaisa },
  },
  {
    id: "total",
    header: "Total",
    cell: ({ row }) => <Money value={paisa(row.original.totalPaisa)} />,
    meta: { label: "Total", align: "right", csv: (note) => note.totalPaisa },
  },
];

/** Picks a return without a note and issues one for it. */
function IssueNote({ onDone }: { onDone: (note: VatNoteDto) => void }) {
  const mutation = useVatMutation();
  const [sourceType, setSourceType] = useState<VatNoteSource>("sale_return");
  const [chosen, setChosen] = useState<VatNoteCandidateDto | null>(null);
  const [reason, setReason] = useState("");
  const [party, setParty] = useState({ name: "", address: "", bin: "" });
  const [id, setId] = useState(() => uuidv7());
  const [error, setError] = useState<string | null>(null);
  const candidates = useQuery({
    queryKey: vatKeys.candidates({ sourceType }),
    queryFn: () =>
      api.get<VatNoteCandidateDto[]>("/vat/notes/candidates", { query: { sourceType } }),
  });
  const rows = candidates.data ?? [];

  const issue = () => {
    if (!chosen) return setError("Choose the return the note is for");
    const bin = party.bin.replace(/\D/g, "");
    if (bin && !/^\d{9}(\d{4})?$/.test(bin)) return setError("A BIN has 9 or 13 digits");
    setError(null);
    mutation.mutate(
      {
        path: "/vat/notes",
        body: {
          id,
          sourceType: chosen.sourceType,
          sourceId: chosen.sourceId,
          ...(reason.trim() ? { reason: reason.trim() } : {}),
          ...(party.name.trim() ? { partyName: party.name.trim() } : {}),
          ...(party.address.trim() ? { partyAddress: party.address.trim() } : {}),
          ...(bin ? { partyBin: bin } : {}),
        },
      },
      {
        onSuccess: (saved) => {
          const note = saved as VatNoteDto;
          toast.success(`${note.number} issued`);
          onDone(note);
        },
        onError: (failure) => {
          setError(errorMessage(failure));
          setId(uuidv7());
        },
      },
    );
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        issue();
      }}
    >
      <DialogHeader>
        <DialogTitle>Issue a credit or debit note</DialogTitle>
        <DialogDescription>
          A credit note (Mushak 6.7) for goods a buyer returned; a debit note (Mushak 6.8) for goods
          returned to a supplier. The amounts come from the return.
        </DialogDescription>
      </DialogHeader>
      <FormError message={error} />
      <Field id="note-source" label="For">
        <SelectControl
          id="note-source"
          value={sourceType}
          onChange={(value) => {
            setSourceType(value as VatNoteSource);
            setChosen(null);
          }}
          placeholder="Kind"
          options={[
            { value: "sale_return", label: "A sale return (credit note)" },
            { value: "purchase_return", label: "A purchase return (debit note)" },
            {
              value: "supplier_claim",
              label: "A price claim on a VAT-invoiced purchase (debit note)",
            },
          ]}
        />
      </Field>
      {candidates.isPending ? (
        <PageSkeleton rows={3} />
      ) : candidates.isError ? (
        <ErrorState error={candidates.error} onRetry={() => void candidates.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={SOURCE_WORDS[sourceType].empty}
          description={
            sourceType === "supplier_claim"
              ? "Settled price-difference claims whose purchase had its input VAT claimed, and no note yet, appear here. Settling normally issues the note; it appears here when that failed, for example for a missing BIN."
              : "Returns with VAT that have no note yet appear here."
          }
        />
      ) : (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">{SOURCE_WORDS[sourceType].one}</legend>
          <ul className="flex max-h-[40dvh] flex-col gap-2 overflow-auto">
            {rows.map((row) => (
              <li key={row.sourceId}>
                <label className="flex cursor-pointer items-center gap-3 rounded-md border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                  <input
                    type="radio"
                    name="note-return"
                    className="size-4 accent-primary"
                    checked={chosen?.sourceId === row.sourceId}
                    onChange={() => {
                      setChosen(row);
                      setParty((current) => ({ ...current, name: row.partyName ?? "" }));
                    }}
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-mono text-sm">{row.sourceNumber ?? "—"}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {formatDate(row.businessDate)} · {row.branch.code}
                      {row.partyName ? ` · ${row.partyName}` : ""}
                    </span>
                  </span>
                  <span className="flex flex-col items-end text-sm">
                    <Money value={paisa(row.totalPaisa)} />
                    <span className="text-xs text-muted-foreground">
                      VAT <Money value={paisa(row.vatPaisa)} />
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      <fieldset className="flex flex-col gap-3 rounded-md border p-3">
        <legend className="px-1 text-sm font-medium">
          {sourceType === "sale_return" ? "Buyer" : "Supplier"} on the note
        </legend>
        <p className="text-xs text-muted-foreground">
          Needed with the address and BIN when the note&apos;s VAT is above the statutory threshold
          (Settings → Statutory values); filled from the return where it has them.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="note-party-name" label="Name">
            <Input
              id="note-party-name"
              maxLength={150}
              value={party.name}
              onChange={(event) => setParty({ ...party, name: event.target.value })}
            />
          </Field>
          <Field id="note-party-bin" label="BIN">
            <Input
              id="note-party-bin"
              inputMode="numeric"
              maxLength={17}
              value={party.bin}
              onChange={(event) => setParty({ ...party, bin: event.target.value })}
              className="font-mono"
            />
          </Field>
        </div>
        <Field id="note-party-address" label="Address">
          <Input
            id="note-party-address"
            maxLength={300}
            value={party.address}
            onChange={(event) => setParty({ ...party, address: event.target.value })}
          />
        </Field>
      </fieldset>
      <Field
        id="note-reason"
        label="Reason on the note"
        hint="Leave empty to use the return's reason"
      >
        <Input
          id="note-reason"
          maxLength={300}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      <DialogFooter>
        <Button
          type="submit"
          disabled={mutation.isPending || !chosen}
          aria-busy={mutation.isPending}
        >
          {mutation.isPending ? "Issuing…" : "Issue note"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** VAT-05: credit notes for sale returns and debit notes for purchase returns. */
export function VatNotes() {
  const router = useRouter();
  const { can, me } = useSession();
  const [open, setOpen] = useState(false);
  const screen = useListScreen<VatNoteDto>({
    screen: "vat.notes",
    path: "/vat/notes",
    queryKey: (query) => vatKeys.notes(query),
    sort: "-createdAt",
    filters: { kind: "", branchId: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const addButton = can("vat.note.create") ? (
    <Button onClick={() => setOpen(true)}>
      <FilePlus2 aria-hidden />
      Issue a note
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Credit and debit notes"
        description="The VAT documents for returns: a credit note when a buyer returns goods, a debit note when goods go back to a supplier."
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(note) => note.id}
        onOpen={(note) => router.push(`/vat/notes/${note.id}`)}
        caption="Credit and debit notes"
        exportName="vat-notes"
        toolbar={
          <FilterBar
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "kind",
                label: "Kind",
                value: state.filters.kind || "any",
                options: [
                  { value: "any", label: "Both" },
                  { value: "credit", label: "Credit notes" },
                  { value: "debit", label: "Debit notes" },
                ],
                onChange: (value) => update({ kind: value === "any" ? "" : value }),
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
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(note) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{note.number}</span>
              <KindBadge kind={note.kind} />
            </div>
            <span className="text-sm">
              {note.partyName ?? "—"} · return {note.sourceNumber ?? "—"}
            </span>
            <span className="flex justify-between gap-2 text-sm text-muted-foreground">
              <span>{formatDate(note.businessDate)}</span>
              <span>
                VAT <Money value={paisa(note.vatPaisa)} />
              </span>
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={FileText}
            title={screen.filtered ? "No notes match" : "No notes yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Issue a credit note for a sale return or a debit note for a purchase return."
            }
            action={
              screen.filtered ? (
                <Button variant="outline" onClick={screen.clearFilters}>
                  Clear filters
                </Button>
              ) : (
                addButton
              )
            }
          />
        }
      />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="md:max-w-xl">
          <IssueNote
            onDone={(note) => {
              setOpen(false);
              router.push(`/vat/notes/${note.id}`);
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

function NoteLines({ note, print }: { note: VatNoteDto; print: boolean }) {
  const cell = print ? "border border-ink px-2 py-1 text-ink" : undefined;
  return (
    <Table className={print ? "text-[9pt]" : undefined}>
      <caption className="sr-only">VAT of {note.number} by rate</caption>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className={cell}>Rate</TableHead>
          <TableHead className={`text-right ${cell ?? ""}`}>Value (no VAT)</TableHead>
          <TableHead className={`text-right ${cell ?? ""}`}>VAT</TableHead>
          <TableHead className={`text-right ${cell ?? ""}`}>Total</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {note.lines.map((line) => (
          <TableRow key={line.vatRateBp}>
            <TableCell className={cell}>{rateLabel(line.vatRateBp)}</TableCell>
            <TableCell className={`text-right ${cell ?? ""}`}>
              <Money value={paisa(line.taxablePaisa)} />
            </TableCell>
            <TableCell className={`text-right ${cell ?? ""}`}>
              <Money value={paisa(line.vatPaisa)} />
            </TableCell>
            <TableCell className={`text-right ${cell ?? ""}`}>
              <Money value={addPaisa(paisa(line.taxablePaisa), paisa(line.vatPaisa))} />
            </TableCell>
          </TableRow>
        ))}
        <TableRow className="bg-muted/50 font-semibold hover:bg-muted/50">
          <TableCell className={cell}>Total</TableCell>
          <TableCell className={`text-right ${cell ?? ""}`}>
            <Money value={paisa(note.taxablePaisa)} />
          </TableCell>
          <TableCell className={`text-right ${cell ?? ""}`}>
            <Money value={paisa(note.vatPaisa)} />
          </TableCell>
          <TableCell className={`text-right ${cell ?? ""}`}>
            <Money value={paisa(note.totalPaisa)} />
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  );
}

/** One note, printable in the Mushak 6.7 / 6.8 layout. */
export function VatNotePage({ id }: { id: string }) {
  const { me, can } = useSession();
  const note = useQuery({
    queryKey: vatKeys.note(id),
    queryFn: () => api.get<VatNoteDto>(`/vat/notes/${id}`),
  });
  const business = useQuery({
    queryKey: ["business"],
    queryFn: () => api.get<BusinessDto>("/business"),
    enabled: can("business.view"),
  });
  const crumbs = [{ label: "Credit and debit notes", href: "/vat/notes" }];
  if (note.isPending) return <PageSkeleton />;
  if (note.isError)
    return (
      <>
        <PageHeader title="VAT note" breadcrumbs={crumbs} />
        <ErrorState error={note.error} onRetry={() => void note.refetch()} />
      </>
    );
  const data = note.data;
  const issuer = business.data;
  const facts: [string, string][] = [
    [data.kind === "credit" ? "Buyer" : "Supplier", data.partyName ?? "—"],
    [data.kind === "credit" ? "Buyer's BIN" : "Supplier's BIN", data.partyBin ?? "—"],
    [data.kind === "credit" ? "Buyer's address" : "Supplier's address", data.partyAddress ?? "—"],
    [
      data.kind === "credit" ? "Original invoice" : "Original bill",
      `${data.originalDocumentNo ?? "—"}${data.originalDocumentDate ? `, ${formatDate(data.originalDocumentDate)}` : ""}`,
    ],
    ["Return", data.sourceNumber ?? "—"],
    ["Reason", data.reason],
    ["Branch", `${data.branch.code} · ${data.branch.name}`],
  ];
  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.number}</span>}
        breadcrumbs={[...crumbs, { label: data.number }]}
        status={<KindBadge kind={data.kind} />}
        facts={[
          { label: "Date", value: formatDate(data.businessDate) },
          { label: "VAT", value: <Money value={paisa(data.vatPaisa)} /> },
        ]}
        primaryAction={
          <Button variant="outline" onClick={() => window.print()}>
            <Printer aria-hidden />
            Print
          </Button>
        }
        tabs={[
          {
            value: "note",
            label: NOTE_KIND_LABELS[data.kind],
            content: (
              <div className="flex flex-col gap-4">
                <dl className="grid gap-3 text-sm sm:grid-cols-2">
                  {facts.map(([label, value]) => (
                    <div key={label} className="flex flex-col gap-0.5">
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd>
                        {label === "Return" ? (
                          <Link href={noteSourceHref(data)} className="font-mono hover:underline">
                            {value}
                          </Link>
                        ) : (
                          value
                        )}
                      </dd>
                    </div>
                  ))}
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-muted-foreground">Issued</dt>
                    <dd>
                      {formatDateTime(data.createdAt)}
                      {data.createdBy ? ` by ${data.createdBy.name}` : ""}
                    </dd>
                  </div>
                </dl>
                <div className="overflow-x-auto rounded-lg border">
                  <NoteLines note={data} print={false} />
                </div>
              </div>
            ),
          },
        ]}
      />
      <PrintRoot page="A4" margin="14mm">
        <div className="flex flex-col gap-4 bg-paper text-[10pt] text-ink">
          <div className="text-center">
            <p className="text-[9pt]">{NOTE_FORM[data.kind]}</p>
            <h1 className="text-[15pt] font-bold">{NOTE_KIND_LABELS[data.kind]}</h1>
          </div>
          <div className="flex flex-col">
            <span className="font-semibold">
              {issuer?.legalName ?? issuer?.name ?? me.business.name}
            </span>
            {issuer?.address ? <span>{issuer.address}</span> : null}
            {issuer?.bin ? <span>BIN {issuer.bin}</span> : null}
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1">
            <div className="flex gap-1">
              <dt>Note number:</dt>
              <dd className="font-semibold">{data.number}</dd>
            </div>
            <div className="flex gap-1">
              <dt>Date:</dt>
              <dd>{formatDate(data.businessDate)}</dd>
            </div>
            {facts.map(([label, value]) => (
              <div key={label} className="flex gap-1">
                <dt>{label}:</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <NoteLines note={data} print />
          <div className="mt-12 flex justify-between text-[9pt]">
            <span className="border-t border-ink pt-1">Issued by {data.createdBy?.name ?? ""}</span>
            <span className="border-t border-ink pt-1">Signature and seal</span>
          </div>
        </div>
      </PrintRoot>
    </>
  );
}
