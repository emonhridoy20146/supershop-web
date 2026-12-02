"use client";

import {
  businessDateOf,
  FEE_PERIODS,
  SUPPLIER_TERM_TYPES,
  TERM_PERIODS,
  uuidv7,
  type SupplierDto,
  type SupplierTermDto,
  type SupplierTermType,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { Handshake, Pencil, Plus, Power, PowerOff, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Field, FormError } from "@/components/form/field";
import { MoneyInput } from "@/components/money-input";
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
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { procurementKeys, useProcurementMutation } from "./api";
import {
  emptyTermDraft,
  PERIOD_LABELS,
  TERM_TYPE_HINTS,
  TERM_TYPE_LABELS,
  termConfigOf,
  termDraftOf,
  termSummary,
  type TermDraft,
} from "./trade-model";

export function useSupplierTerms(supplierId: string) {
  return useQuery({
    queryKey: procurementKeys.terms(supplierId),
    queryFn: () =>
      api.get<SupplierTermDto[]>("/supplier-terms", { query: { supplierId, status: "all" } }),
  });
}

function validity(term: SupplierTermDto): string {
  return term.validTo
    ? `${formatDate(term.validFrom)} – ${formatDate(term.validTo)}`
    : `From ${formatDate(term.validFrom)}, no end date`;
}

/** SRM-03: one supplier's trade terms — discounts, rebates, fees — added and changed here. */
export function SupplierTermsTab({ supplier }: { supplier: Pick<SupplierDto, "id" | "name"> }) {
  const { can } = useSession();
  const canManage = can("supplier_terms.manage");
  const terms = useSupplierTerms(supplier.id);
  const mutation = useProcurementMutation<SupplierTermDto>();
  const [editing, setEditing] = useState<SupplierTermDto | "new" | null>(null);
  const [toggling, setToggling] = useState<SupplierTermDto | null>(null);

  if (terms.isPending) return <PageSkeleton rows={3} />;
  if (terms.isError) return <ErrorState error={terms.error} onRetry={() => void terms.refetch()} />;
  const rows = [...terms.data].sort(
    (a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name),
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="max-w-prose text-sm text-muted-foreground">
          Discounts are shown to buyers and payers. Rebates and fees accrue each period as money the
          supplier owes, settled with a debit note.
        </p>
        {canManage ? (
          <Button onClick={() => setEditing("new")}>
            <Plus aria-hidden />
            Add term
          </Button>
        ) : null}
      </div>
      {rows.length === 0 ? (
        <EmptyState
          icon={Handshake}
          title="No trade terms"
          description={`Record what ${supplier.name} gives: a base discount, an early payment discount, volume rebates, listing or display fees, promotional funds.`}
        />
      ) : (
        <ul className="flex flex-col divide-y rounded-md border" aria-label="Trade terms">
          {rows.map((term) => (
            <li key={term.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 p-3">
              <div className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{term.name}</span>
                  <Badge tone="neutral">{TERM_TYPE_LABELS[term.type]}</Badge>
                  {term.accrues ? <Badge tone="info">Accrues</Badge> : null}
                  {term.isActive ? null : <Badge tone="neutral">Inactive</Badge>}
                </span>
                <span className="text-sm">{termSummary(term)}</span>
                <span className="text-xs text-muted-foreground">{validity(term)}</span>
              </div>
              {canManage ? (
                <div className="flex gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditing(term)}
                    aria-label={`Change ${term.name}`}
                  >
                    <Pencil aria-hidden />
                    Change
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setToggling(term)}
                    aria-label={`${term.isActive ? "Stop" : "Restart"} ${term.name}`}
                  >
                    {term.isActive ? <PowerOff aria-hidden /> : <Power aria-hidden />}
                    {term.isActive ? "Stop" : "Restart"}
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={editing !== null} onOpenChange={(open) => (open ? null : setEditing(null))}>
        <DialogContent className="sm:max-w-xl">
          {editing ? (
            <TermForm
              key={editing === "new" ? "new" : editing.id}
              supplierId={supplier.id}
              term={editing === "new" ? null : editing}
              onDone={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={toggling !== null}
        onOpenChange={(open) => (open ? null : setToggling(null))}
        title={toggling?.isActive ? `Stop ${toggling.name}?` : `Restart ${toggling?.name ?? ""}?`}
        description={
          toggling?.isActive
            ? "It no longer applies or accrues. Accruals already made stay."
            : "It applies again within its dates."
        }
        confirmLabel={toggling?.isActive ? "Stop term" : "Restart term"}
        destructive={toggling?.isActive}
        pending={mutation.isPending}
        onConfirm={() => {
          if (!toggling) return;
          mutation.mutate(
            {
              method: "patch",
              path: `/supplier-terms/${toggling.id}`,
              body: { isActive: !toggling.isActive, ifUnmodifiedSince: toggling.updatedAt },
            },
            {
              onSuccess: () => {
                toast.success(toggling.isActive ? "Term stopped" : "Term restarted");
                setToggling(null);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          );
        }}
      />
    </div>
  );
}

function TermForm({
  supplierId,
  term,
  onDone,
}: {
  supplierId: string;
  term: SupplierTermDto | null;
  onDone: () => void;
}) {
  const mutation = useProcurementMutation<SupplierTermDto>();
  const [id] = useState(() => term?.id ?? uuidv7());
  const [draft, setDraft] = useState<TermDraft>(() =>
    term ? termDraftOf(term) : emptyTermDraft("volume_rebate", businessDateOf(new Date())),
  );
  const [problem, setProblem] = useState<{ field: string; message: string } | null>(null);
  const change = (patch: Partial<TermDraft>) => {
    setProblem(null);
    setDraft((current) => ({ ...current, ...patch }));
  };
  const errorFor = (field: string) => (problem?.field === field ? problem.message : undefined);
  const fees =
    draft.type === "listing_fee" || draft.type === "display_fee" || draft.type === "promo_fund";

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const result = termConfigOf(draft);
        if ("problem" in result) return setProblem(result.problem);
        const body = term
          ? {
              name: draft.name.trim(),
              config: result.config,
              validTo: draft.validTo || null,
              ifUnmodifiedSince: term.updatedAt,
            }
          : {
              id,
              supplierId,
              type: draft.type,
              name: draft.name.trim(),
              config: result.config,
              validFrom: draft.validFrom,
              validTo: draft.validTo || null,
            };
        mutation.mutate(
          term
            ? { method: "patch", path: `/supplier-terms/${term.id}`, body }
            : { method: "post", path: "/supplier-terms", body },
          {
            onSuccess: () => {
              toast.success(term ? "Term changed" : "Term added");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>{term ? `Change ${term.name}` : "Add a trade term"}</DialogTitle>
        <DialogDescription>{TERM_TYPE_HINTS[draft.type]}</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="term-type" label="Kind" required>
          <SelectControl
            id="term-type"
            value={draft.type}
            disabled={term !== null}
            onChange={(value) => change({ type: value as SupplierTermType })}
            placeholder="Choose"
            options={SUPPLIER_TERM_TYPES.map((type) => ({
              value: type,
              label: TERM_TYPE_LABELS[type],
            }))}
          />
        </Field>
        <Field id="term-name" label="Name" required error={errorFor("name")}>
          <Input
            id="term-name"
            value={draft.name}
            maxLength={120}
            placeholder="e.g. 2026 volume rebate"
            onChange={(event) => change({ name: event.target.value })}
          />
        </Field>
        <Field
          id="term-from"
          label="Applies from"
          required
          hint={term ? "The start cannot change; stop the term and add a new one." : undefined}
        >
          <Input
            id="term-from"
            type="date"
            value={draft.validFrom}
            disabled={term !== null}
            onChange={(event) => change({ validFrom: event.target.value })}
          />
        </Field>
        <Field id="term-to" label="Until" hint="Optional" error={errorFor("validTo")}>
          <Input
            id="term-to"
            type="date"
            value={draft.validTo}
            min={draft.validFrom}
            onChange={(event) => change({ validTo: event.target.value })}
          />
        </Field>
      </div>

      {draft.type === "base_discount" || draft.type === "payment_discount" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="term-rate" label="Discount (%)" required error={errorFor("rate")}>
            <Input
              id="term-rate"
              inputMode="decimal"
              value={draft.rate}
              placeholder="e.g. 2.5"
              onChange={(event) => change({ rate: event.target.value })}
            />
          </Field>
          {draft.type === "payment_discount" ? (
            <Field
              id="term-days"
              label="If paid within (days)"
              required
              error={errorFor("withinDays")}
            >
              <Input
                id="term-days"
                inputMode="numeric"
                value={draft.withinDays}
                onChange={(event) => change({ withinDays: event.target.value })}
              />
            </Field>
          ) : null}
        </div>
      ) : null}

      {fees ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="term-amount" label="Amount" required error={errorFor("amount")}>
            <MoneyInput
              id="term-amount"
              value={draft.amount}
              onChange={(amount) => change({ amount })}
            />
          </Field>
          <Field id="term-fee-period" label="How often" required>
            <SelectControl
              id="term-fee-period"
              value={draft.feePeriod}
              onChange={(value) => change({ feePeriod: value as TermDraft["feePeriod"] })}
              placeholder="Choose"
              options={FEE_PERIODS.map((period) => ({
                value: period,
                label: PERIOD_LABELS[period],
              }))}
            />
          </Field>
        </div>
      ) : null}

      {draft.type === "volume_rebate" ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">Slabs</legend>
          <Field id="term-rebate-period" label="Purchases counted over" required>
            <SelectControl
              id="term-rebate-period"
              value={draft.rebatePeriod}
              onChange={(value) => change({ rebatePeriod: value as TermDraft["rebatePeriod"] })}
              placeholder="Choose"
              options={TERM_PERIODS.map((period) => ({
                value: period,
                label: PERIOD_LABELS[period],
              }))}
            />
          </Field>
          <p className="text-xs text-muted-foreground">
            The rate of the highest slab reached applies to the whole period&apos;s purchases
            (receipts less returns, before VAT).
          </p>
          <ol className="flex flex-col gap-2">
            {draft.slabs.map((slab, index) => (
              <li key={index} className="flex flex-col gap-1">
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-0 flex-1 basis-36">
                    <MoneyInput
                      aria-label={`Slab ${index + 1}: purchases from`}
                      value={slab.from}
                      onChange={(from) =>
                        change({
                          slabs: draft.slabs.map((entry, at) =>
                            at === index ? { ...entry, from } : entry,
                          ),
                        })
                      }
                    />
                  </div>
                  <Input
                    aria-label={`Slab ${index + 1}: rebate (%)`}
                    placeholder="%"
                    inputMode="decimal"
                    className="w-24"
                    value={slab.rate}
                    onChange={(event) =>
                      change({
                        slabs: draft.slabs.map((entry, at) =>
                          at === index ? { ...entry, rate: event.target.value } : entry,
                        ),
                      })
                    }
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove slab ${index + 1}`}
                    disabled={draft.slabs.length === 1}
                    onClick={() => change({ slabs: draft.slabs.filter((_, at) => at !== index) })}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </div>
                {errorFor(`slab-${index}`) ? (
                  <p role="alert" className="text-xs font-medium text-destructive-strong">
                    {errorFor(`slab-${index}`)}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            disabled={draft.slabs.length >= 10}
            onClick={() => change({ slabs: [...draft.slabs, { from: null, rate: "" }] })}
          >
            <Plus aria-hidden />
            Add slab
          </Button>
        </fieldset>
      ) : null}

      <FormError message={mutation.isError ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {term ? "Save changes" : "Add term"}
        </Button>
      </DialogFooter>
    </form>
  );
}
