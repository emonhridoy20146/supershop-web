"use client";

import {
  PROMOTION_FUNDER_KIND_LABELS,
  PROMOTION_FUNDER_KINDS,
  uuidv7,
  type PromotionFunderDto,
  type PromotionFunderKind,
} from "@supershop/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Landmark, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { describedBy, Field, FormError } from "@/components/form/field";
import { FilterBar } from "@/components/filter-bar";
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
import { errorMessage, fieldErrorsOf, isStale } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import {
  createFunderBody,
  emptyFunder,
  funderFormOf,
  funderProblems,
  funderSummary,
  updateFunderBody,
  type FunderForm,
} from "./funder-model";

/** PRC-15 / PRC-16 (D-191): the banks and MFS providers that pay for promotions. */

export const funderKeys = {
  all: ["promotion-funders"] as const,
  list: (query: unknown) => ["promotion-funders", "list", query] as const,
};

/** Server field paths as the form's keys. */
const FIELD_OF: Record<string, keyof FunderForm> = { cardBinPrefixes: "bins" };

const columns: ColumnDef<PromotionFunderDto>[] = [
  {
    id: "name",
    header: "Funder",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span className="font-medium">{row.original.name}</span>
        <span className="font-mono text-xs text-muted-foreground">{row.original.code}</span>
      </span>
    ),
    meta: { label: "Funder", sortField: "name", csv: (funder) => funder.name },
  },
  {
    id: "kind",
    header: "Kind",
    cell: ({ row }) => PROMOTION_FUNDER_KIND_LABELS[row.original.kind],
    meta: { label: "Kind", csv: (funder) => PROMOTION_FUNDER_KIND_LABELS[funder.kind] },
  },
  {
    id: "cards",
    header: "Cards and points",
    cell: ({ row }) => (
      <span className="text-sm text-muted-foreground">{funderSummary(row.original)}</span>
    ),
    meta: { label: "Cards and points", csv: (funder) => funder.cardBinPrefixes.join(" ") },
  },
  {
    id: "claims",
    header: "Claims to",
    cell: ({ row }) => <span className="break-all text-sm">{row.original.claimEmail ?? "—"}</span>,
    meta: { label: "Claims to", lowPriority: true, csv: (funder) => funder.claimEmail ?? "" },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.isActive ? "active" : "inactive"} />,
    meta: { label: "Status", csv: (funder) => (funder.isActive ? "Active" : "Inactive") },
  },
];

function FunderDialog({
  funder,
  onClose,
}: {
  /** null: a new funder. */
  funder: PromotionFunderDto | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<FunderForm>(() => (funder ? funderFormOf(funder) : emptyFunder));
  const [problems, setProblems] = useState<Partial<Record<keyof FunderForm, string>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (body: object) =>
      funder
        ? api.patch<PromotionFunderDto>(`/promotion-funders/${funder.id}`, body)
        : api.post<PromotionFunderDto>("/promotion-funders", body),
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: funderKeys.all });
      toast.success(funder ? `${saved.name} saved` : `${saved.name} added`);
      onClose();
    },
    onError: (error) => {
      const fields = fieldErrorsOf(error);
      setProblems(
        Object.fromEntries(
          Object.entries(fields).map(([path, message]) => [FIELD_OF[path] ?? path, message]),
        ),
      );
      setFailure(
        isStale(error)
          ? "Someone else changed this funder. Close this and open it again."
          : Object.keys(fields).length > 0
            ? null
            : errorMessage(error),
      );
    },
  });
  const set = (patch: Partial<FunderForm>) => setForm((current) => ({ ...current, ...patch }));
  const bank = form.kind === "bank";
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setFailure(null);
        const found = funderProblems(form);
        setProblems(found);
        if (Object.keys(found).length > 0) return;
        if (!funder) return save.mutate(createFunderBody(id, form));
        const body = updateFunderBody(funder, form);
        if (body) save.mutate(body);
        else onClose();
      }}
    >
      <DialogHeader>
        <DialogTitle>{funder ? `Edit ${funder.name}` : "Add a funder"}</DialogTitle>
        <DialogDescription>
          A bank or mobile wallet that pays a share of a promotion, claimed from them later.
        </DialogDescription>
      </DialogHeader>
      <FormError message={failure} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field
          id="funder-code"
          label="Code"
          required
          hint={funder ? "Cannot change." : "e.g. EBL or BKASH"}
          error={problems.code}
        >
          <Input
            {...describedBy("funder-code", problems.code)}
            value={form.code}
            onChange={(event) => set({ code: event.target.value.toUpperCase() })}
            maxLength={20}
            autoComplete="off"
            className="font-mono uppercase"
            disabled={funder !== null}
          />
        </Field>
        <Field
          id="funder-name"
          label="Name"
          required
          error={problems.name}
          className="sm:col-span-2"
        >
          <Input
            {...describedBy("funder-name", problems.name)}
            value={form.name}
            onChange={(event) => set({ name: event.target.value })}
            maxLength={120}
            autoComplete="off"
          />
        </Field>
      </div>
      <Field
        id="funder-kind"
        label="Kind"
        required
        hint={funder ? "Cannot change: promotions name a funder by its kind." : undefined}
        error={problems.kind}
      >
        <SelectControl
          id="funder-kind"
          value={form.kind}
          onChange={(value) => set({ kind: value as PromotionFunderKind })}
          placeholder="Choose"
          options={PROMOTION_FUNDER_KINDS.map((kind) => ({
            value: kind,
            label: PROMOTION_FUNDER_KIND_LABELS[kind],
          }))}
          disabled={funder !== null}
        />
      </Field>
      {bank ? (
        <>
          <Field
            id="funder-bins"
            label="Card BIN prefixes"
            hint="The first 4 to 8 digits of the bank's cards, one per line. Card offers and reward points find the bank by them."
            error={problems.bins}
          >
            <Textarea
              {...describedBy("funder-bins", problems.bins)}
              value={form.bins}
              onChange={(event) => set({ bins: event.target.value.replace(/[^\d\s,;]/g, "") })}
              rows={3}
              inputMode="numeric"
              className="font-mono"
            />
          </Field>
          <SwitchRow
            id="funder-points"
            label="Takes reward points at the counter"
            description="Its cardholders may pay with reward points (PRC-16); the bank is claimed for them."
            checked={form.acceptsRewardPoints}
            onCheckedChange={(acceptsRewardPoints) => set({ acceptsRewardPoints })}
          />
        </>
      ) : null}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id="funder-contact" label="Contact person" error={problems.contactName}>
          <Input
            id="funder-contact"
            value={form.contactName}
            onChange={(event) => set({ contactName: event.target.value })}
            maxLength={120}
            autoComplete="off"
          />
        </Field>
        <Field id="funder-phone" label="Phone" error={problems.phone}>
          <Input
            {...describedBy("funder-phone", problems.phone)}
            value={form.phone}
            onChange={(event) => set({ phone: event.target.value })}
            inputMode="tel"
            autoComplete="off"
          />
        </Field>
      </div>
      <Field
        id="funder-email"
        label="Claims sent to"
        hint="The email address the claim file goes to."
        error={problems.claimEmail}
      >
        <Input
          {...describedBy("funder-email", problems.claimEmail)}
          type="email"
          value={form.claimEmail}
          onChange={(event) => set({ claimEmail: event.target.value })}
          autoComplete="off"
        />
      </Field>
      <SwitchRow
        id="funder-active"
        label="Active"
        description="Only active funders can be chosen for new promotions and match cards."
        checked={form.isActive}
        onCheckedChange={(isActive) => set({ isActive })}
      />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending} aria-busy={save.isPending}>
          {save.isPending ? "Saving…" : funder ? "Save funder" : "Add funder"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function PromotionFundersList() {
  const { can } = useSession();
  const manage = can("promotion_funder.manage");
  const [editing, setEditing] = useState<PromotionFunderDto | "new" | null>(null);
  const screen = useListScreen<PromotionFunderDto>({
    screen: "promotions.funders",
    path: "/promotion-funders",
    queryKey: (query) => funderKeys.list(query),
    sort: "name",
    filters: { kind: "", active: "true" },
  });
  const { state, update } = screen;
  const add = manage ? (
    <Button onClick={() => setEditing("new")}>
      <Plus aria-hidden />
      Add funder
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Funders"
        description="Banks and mobile wallets that pay a share of promotions: their card BINs, reward points and where claims go."
        primaryAction={add}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(funder) => funder.id}
        {...(manage ? { onOpen: (funder: PromotionFunderDto) => setEditing(funder) } : {})}
        caption="Funders"
        exportName="promotion-funders"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search name or code",
            }}
            filters={[
              {
                key: "kind",
                label: "Kind",
                value: state.filters.kind ?? "",
                options: [
                  { value: "", label: "Banks and wallets" },
                  ...PROMOTION_FUNDER_KINDS.map((kind) => ({
                    value: kind,
                    label: PROMOTION_FUNDER_KIND_LABELS[kind],
                  })),
                ],
                onChange: (kind) => update({ kind }),
              },
              {
                key: "active",
                label: "Status",
                value: state.filters.active ?? "",
                options: [
                  { value: "true", label: "Active" },
                  { value: "false", label: "Inactive" },
                  { value: "", label: "Any status" },
                ],
                onChange: (active) => update({ active }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(funder) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 font-medium">{funder.name}</span>
              <StatusBadge status={funder.isActive ? "active" : "inactive"} />
            </div>
            <span className="text-sm text-muted-foreground">
              <span className="font-mono">{funder.code}</span> ·{" "}
              {PROMOTION_FUNDER_KIND_LABELS[funder.kind]} · {funderSummary(funder)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Landmark}
            title={screen.filtered ? "No funders match" : "No funders yet"}
            description={
              screen.filtered
                ? "Try another kind or status, or clear the filters."
                : "Add the banks and wallets that pay for card and wallet offers, so promotions can name them and claims can be made."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
      <Dialog open={editing !== null} onOpenChange={(open) => (open ? null : setEditing(null))}>
        <DialogContent>
          {editing !== null ? (
            <FunderDialog
              key={editing === "new" ? "new" : editing.id}
              funder={editing === "new" ? null : editing}
              onClose={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
