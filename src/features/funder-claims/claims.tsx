"use client";

import {
  FUNDER_CLAIM_SOURCES,
  FUNDER_CLAIM_STATUSES,
  paisa,
  uuidv7,
  type FunderClaimDetailDto,
  type FunderClaimDto,
  type FunderClaimSource,
} from "@supershop/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { FilePlus2, HandCoins } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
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
import { funderSearch, searchSuppliers } from "@/features/promotion-funders/funder-search";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import {
  claimPeriodText,
  claimProblems,
  createClaimBody,
  emptyClaimForm,
  FUNDER_CLAIM_SOURCE_LABELS,
  FUNDER_CLAIM_STATUS_STYLE,
  funderClaimHref,
  type ClaimForm,
} from "./claim-model";

/** PRC-15 / PRC-16 / PRC-19 (D-192): claims on the funders of promotions. */

export const funderClaimKeys = {
  all: ["funder-claims"] as const,
  list: (query: unknown) => ["funder-claims", "list", query] as const,
  one: (id: string) => ["funder-claims", "one", id] as const,
  reconciliation: (branchId: string) => ["funder-claims", "reconciliation", branchId] as const,
};

/** Writes to a claim; refreshes claims, the books and supplier claims (bill-back). */
export function useFunderClaimMutation<T>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { path: string; body: unknown }) => api.post<T>(input.path, input.body),
    onSuccess: () =>
      Promise.all(
        [funderClaimKeys.all, ["procurement"], ["accounting"], ["reports"], ["cash"]].map(
          (queryKey) => queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

const columns: ColumnDef<FunderClaimDto>[] = [
  {
    id: "number",
    header: "Claim",
    cell: ({ row }) => (
      <Link href={funderClaimHref(row.original.id)} className="font-mono font-medium underline">
        {row.original.number}
      </Link>
    ),
    meta: { label: "Claim", sortField: "number", csv: (claim) => claim.number },
  },
  {
    id: "funder",
    header: "Funder",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span>{row.original.funder.name}</span>
        <span className="text-xs text-muted-foreground">
          {FUNDER_CLAIM_SOURCE_LABELS[row.original.source]}
          {row.original.supplier ? ` · billed to ${row.original.supplier.name}` : ""}
        </span>
      </span>
    ),
    meta: { label: "Funder", csv: (claim) => claim.funder.name },
  },
  {
    id: "period",
    header: "Period",
    cell: ({ row }) => claimPeriodText(row.original),
    meta: { label: "Period", csv: (claim) => `${claim.from} to ${claim.to}` },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => row.original.branch.name,
    meta: { label: "Branch", lowPriority: true, csv: (claim) => claim.branch.name },
  },
  {
    id: "claimed",
    header: "Claimed",
    cell: ({ row }) => <Money value={paisa(row.original.claimedPaisa)} />,
    meta: {
      label: "Claimed",
      align: "right",
      sortField: "claimedPaisa",
      csv: (claim) => String(claim.claimedPaisa),
    },
  },
  {
    id: "outstanding",
    header: "Outstanding",
    cell: ({ row }) => <Money value={paisa(row.original.outstandingPaisa)} />,
    meta: { label: "Outstanding", align: "right", csv: (claim) => String(claim.outstandingPaisa) },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => {
      const style = FUNDER_CLAIM_STATUS_STYLE[row.original.status];
      return <StatusBadge status={style.status} label={style.label} />;
    },
    meta: { label: "Status", csv: (claim) => FUNDER_CLAIM_STATUS_STYLE[claim.status].label },
  },
];

export function FunderClaimsList() {
  const { can } = useSession();
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const screen = useListScreen<FunderClaimDto>({
    screen: "promotions.claims",
    path: "/funder-claims",
    queryKey: (query) => funderClaimKeys.list(query),
    sort: "-createdAt",
    filters: { status: "", source: "" },
  });
  const { state, update } = screen;
  const add = can("funder_claim.manage") ? (
    <Button onClick={() => setCreating(true)}>
      <FilePlus2 aria-hidden />
      New claim
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Funder claims"
        description="What banks, wallets, suppliers and brand owners owe for the promotions they fund, claimed for closed days."
        primaryAction={add}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(claim) => claim.id}
        onOpen={(claim) => router.push(funderClaimHref(claim.id))}
        caption="Funder claims"
        exportName="funder-claims"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search claim number or funder",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...FUNDER_CLAIM_STATUSES.map((status) => ({
                    value: status,
                    label: FUNDER_CLAIM_STATUS_STYLE[status].label,
                  })),
                ],
                onChange: (status) => update({ status }),
              },
              {
                key: "source",
                label: "Funder kind",
                value: state.filters.source ?? "",
                options: [
                  { value: "", label: "Every funder" },
                  ...FUNDER_CLAIM_SOURCES.map((source) => ({
                    value: source,
                    label: FUNDER_CLAIM_SOURCE_LABELS[source],
                  })),
                ],
                onChange: (source) => update({ source }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(claim) => {
          const style = FUNDER_CLAIM_STATUS_STYLE[claim.status];
          return (
            <div className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="min-w-0 font-mono font-medium">{claim.number}</span>
                <StatusBadge status={style.status} label={style.label} />
              </div>
              <span className="text-sm">
                {claim.funder.name} · {FUNDER_CLAIM_SOURCE_LABELS[claim.source]}
              </span>
              <span className="text-sm text-muted-foreground">{claimPeriodText(claim)}</span>
              <span className="text-sm">
                Claimed <Money value={paisa(claim.claimedPaisa)} /> · outstanding{" "}
                <Money value={paisa(claim.outstandingPaisa)} />
              </span>
            </div>
          );
        }}
        empty={
          <EmptyState
            icon={HandCoins}
            title={screen.filtered ? "No claims match" : "No claims yet"}
            description={
              screen.filtered
                ? "Try another status or funder kind, or clear the filters."
                : "When a promotion is paid partly by a bank, wallet, supplier or brand, claim their share here once the days are closed."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="md:max-w-xl">
          {creating ? <NewClaimForm onClose={() => setCreating(false)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Server field paths shown under a field; the body's field names match the form's. */
const FIELD_KEYS: readonly (keyof ClaimForm)[] = ["funderId", "supplierId", "from", "to"];

function NewClaimForm({ onClose }: { onClose: () => void }) {
  const { me, activeBranch } = useSession();
  const router = useRouter();
  const mutation = useFunderClaimMutation<FunderClaimDetailDto>();
  const [id] = useState(uuidv7);
  const [branchId, setBranchId] = useState(activeBranch?.id ?? me.branches[0]?.id ?? "");
  const [form, setForm] = useState<ClaimForm>(() => emptyClaimForm(new Date()));
  const [funder, setFunder] = useState<{ id: string; name: string } | null>(null);
  const [supplier, setSupplier] = useState<{ id: string; name: string } | null>(null);
  const [shown, setShown] = useState<Partial<Record<keyof ClaimForm, string>>>({});
  const set = (patch: Partial<ClaimForm>) => setForm((current) => ({ ...current, ...patch }));
  const server = fieldErrorsOf(mutation.error);
  const errorOf = (key: keyof ClaimForm) => shown[key] ?? server[key];
  const fieldError = FIELD_KEYS.some((key) => key in server);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const problems = claimProblems(form, new Date());
        setShown(problems);
        if (Object.keys(problems).length > 0 || branchId === "") return;
        mutation.mutate(
          { path: "/funder-claims", body: createClaimBody(id, branchId, form) },
          {
            onSuccess: (claim) => {
              toast.success(`Claim ${claim.number} made`);
              onClose();
              router.push(funderClaimHref(claim.id));
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>New funder claim</DialogTitle>
        <DialogDescription>
          Gathers the funder&apos;s share of the branch&apos;s promotions over closed days, less
          what returns gave back. Each sale is claimed once.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="claim-branch" label="Branch" required>
          <SelectControl
            id="claim-branch"
            value={branchId}
            onChange={setBranchId}
            placeholder="Choose the branch"
            options={me.branches.map((branch) => ({
              value: branch.id,
              label: `${branch.code} · ${branch.name}`,
            }))}
          />
        </Field>
        <Field id="claim-source" label="Who pays" required>
          <SelectControl
            id="claim-source"
            value={form.source}
            onChange={(value) => {
              set({ source: value as FunderClaimSource, funderId: "", supplierId: "" });
              setFunder(null);
              setSupplier(null);
            }}
            placeholder="Choose"
            options={FUNDER_CLAIM_SOURCES.map((source) => ({
              value: source,
              label: FUNDER_CLAIM_SOURCE_LABELS[source],
            }))}
          />
        </Field>
      </div>
      <Field
        id="claim-funder"
        label={FUNDER_CLAIM_SOURCE_LABELS[form.source]}
        required
        error={errorOf("funderId")}
      >
        <EntityPicker
          id="claim-funder"
          value={funder}
          onChange={(value) => {
            setFunder(value);
            set({ funderId: value?.id ?? "" });
          }}
          search={funderSearch(form.source)}
          getKey={(value) => value.id}
          renderOption={(value) => value.name}
          renderValue={(value) => value.name}
          placeholder="Search"
          queryKey={["funder-claim-funder", form.source]}
          invalid={Boolean(errorOf("funderId"))}
        />
      </Field>
      {form.source === "brand" ? (
        <Field
          id="claim-supplier"
          label="Billed to supplier"
          hint="The supplier that distributes the brand pays its share by debit note."
          required
          error={errorOf("supplierId")}
        >
          <EntityPicker
            id="claim-supplier"
            value={supplier}
            onChange={(value) => {
              setSupplier(value);
              set({ supplierId: value?.id ?? "" });
            }}
            search={searchSuppliers}
            getKey={(value) => value.id}
            renderOption={(value) => value.name}
            renderValue={(value) => value.name}
            placeholder="Search suppliers"
            queryKey={["funder-claim-supplier"]}
            invalid={Boolean(errorOf("supplierId"))}
          />
        </Field>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="claim-from" label="From" required error={errorOf("from")}>
          <Input
            id="claim-from"
            type="date"
            value={form.from}
            onChange={(event) => set({ from: event.target.value })}
          />
        </Field>
        <Field
          id="claim-to"
          label="To"
          hint="Yesterday at the latest"
          required
          error={errorOf("to")}
        >
          <Input
            id="claim-to"
            type="date"
            value={form.to}
            onChange={(event) => set({ to: event.target.value })}
          />
        </Field>
      </div>
      <Field id="claim-note" label="Note" hint="Optional">
        <Textarea
          id="claim-note"
          value={form.note}
          maxLength={500}
          onChange={(event) => set({ note: event.target.value })}
        />
      </Field>
      <FormError message={mutation.isError && !fieldError ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {mutation.isPending ? "Making…" : "Make claim"}
        </Button>
      </DialogFooter>
    </form>
  );
}
