"use client";

import { paisa, type CustomerDuplicateDto, type CustomerMergeSideDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Merge, UsersRound } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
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
import { Textarea } from "@/components/ui/textarea";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { formatDate, formatPhone } from "@/lib/format";
import { customerKeys } from "./api";

const REASON_LABELS: Readonly<Record<CustomerDuplicateDto["reasons"][number], string>> = {
  same_name: "Same name",
  similar_name: "Similar name",
  same_email: "Same email",
  same_phone_digits: "Same phone",
};

/** The customer to keep by default: the older record (it carries the longer history). */
export function defaultKeep(pair: CustomerDuplicateDto): 0 | 1 {
  return pair.customers[0].createdAt <= pair.customers[1].createdAt ? 0 : 1;
}

/** Why the merge would be refused, or null: the merged-away customer may not owe on credit. */
export function mergeBlock(
  source: Pick<CustomerMergeSideDto, "creditBalancePaisa" | "name">,
): string | null {
  return source.creditBalancePaisa !== null && source.creditBalancePaisa > 0
    ? `${source.name} owes on credit. Collect it or move it first; a customer who owes is never merged away.`
    : null;
}

function Side({ side, keep }: { side: CustomerMergeSideDto; keep: boolean }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1 rounded-md border p-3">
      <span className="flex flex-wrap items-center gap-2">
        <Link href={`/customers/${side.id}`} className="font-medium hover:underline">
          {side.name}
        </Link>
        {keep ? <Badge tone="success">Keep</Badge> : <Badge tone="neutral">Merge away</Badge>}
      </span>
      <span className="text-xs text-muted-foreground">
        {side.code} · since {formatDate(side.createdAt.slice(0, 10))}
      </span>
      <span className="text-sm">
        {side.phone ? formatPhone(side.phone) : "No phone"}
        {side.email ? ` · ${side.email}` : ""}
      </span>
      <span className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
        <span>{side.points.toLocaleString("en-US")} points</span>
        <span>
          Store credit <Money value={paisa(side.storeCreditPaisa)} />
        </span>
        {side.creditBalancePaisa !== null ? (
          <span>
            Owes <Money value={paisa(side.creditBalancePaisa)} />
          </span>
        ) : null}
      </span>
    </div>
  );
}

function MergeForm({ pair, onDone }: { pair: CustomerDuplicateDto; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [keep, setKeep] = useState<0 | 1>(defaultKeep(pair));
  const [reason, setReason] = useState("Same person entered twice");
  const [error, setError] = useState<string | null>(null);
  const target = pair.customers[keep];
  const source = pair.customers[keep === 0 ? 1 : 0];
  const block = mergeBlock(source);
  const mutation = useMutation({
    mutationFn: () =>
      api.post<unknown>(`/customers/${target.id}/merge`, {
        sourceId: source.id,
        reason: reason.trim(),
      }),
    onSuccess: () =>
      Promise.all(
        [customerKeys.all, ["customer-duplicates"], ["credit"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
  const submit = () => {
    if (!reason.trim()) return setError("Say why they are the same customer");
    setError(null);
    mutation.mutate(undefined, {
      onSuccess: () => {
        toast.success(`${source.name} merged into ${target.name}`);
        onDone();
      },
      onError: (failure) => setError(errorMessage(failure)),
    });
  };
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>Merge two customers</DialogTitle>
        <DialogDescription>
          The customer merged away is closed, never deleted. Their sales, points, store credit and
          history move to the one you keep.
        </DialogDescription>
      </DialogHeader>
      <FormError message={error} />
      <Field id="merge-keep" label="Keep">
        <SelectControl
          id="merge-keep"
          value={String(keep)}
          onChange={(value) => setKeep(value === "1" ? 1 : 0)}
          placeholder="Keep"
          options={pair.customers.map((side, index) => ({
            value: String(index),
            label: `${side.name} (${side.code})`,
          }))}
        />
      </Field>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Side side={target} keep />
        <Side side={source} keep={false} />
      </div>
      {block ? (
        <Alert tone="warning" title="Cannot merge yet">
          {block}
        </Alert>
      ) : null}
      <Field id="merge-reason" label="Reason" required>
        <Textarea
          id="merge-reason"
          rows={2}
          maxLength={300}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={mutation.isPending || block !== null}
          aria-busy={mutation.isPending}
        >
          <Merge aria-hidden />
          {mutation.isPending ? "Merging…" : `Merge into ${target.name}`}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** CUS-06: customers that look like the same person, to merge into one. */
export function CustomerDuplicates() {
  const [similarity, setSimilarity] = useState("60");
  const [target, setTarget] = useState<CustomerDuplicateDto | null>(null);
  const [open, setOpen] = useState(false);
  const pairs = useQuery({
    queryKey: ["customer-duplicates", similarity],
    queryFn: () =>
      api.get<CustomerDuplicateDto[]>("/customer-duplicates", {
        query: { minSimilarity: similarity },
      }),
  });
  const rows = pairs.data ?? [];
  return (
    <>
      <PageHeader
        title="Possible duplicates"
        description="Customers with the same phone or email, or very alike names. Check each pair; merge the ones that are the same person."
      />
      <div className="flex flex-col gap-4">
        <div className="w-full sm:w-64">
          <SelectControl
            id="duplicates-similarity"
            ariaLabel="How alike the names must be"
            value={similarity}
            onChange={setSimilarity}
            placeholder="Names alike"
            options={[
              { value: "90", label: "Names almost the same" },
              { value: "75", label: "Names very alike" },
              { value: "60", label: "Names alike" },
              { value: "45", label: "Names somewhat alike" },
            ]}
          />
        </div>
        {pairs.isPending ? (
          <PageSkeleton />
        ) : pairs.isError ? (
          <ErrorState error={pairs.error} onRetry={() => void pairs.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={UsersRound}
            title="No likely duplicates"
            description="No two customers share a phone or email or have names this alike."
          />
        ) : (
          <ul className="flex flex-col gap-3" aria-label="Possible duplicates">
            {rows.map((pair) => {
              const keep = defaultKeep(pair);
              return (
                <li
                  key={`${pair.customers[0].id}:${pair.customers[1].id}`}
                  className="flex flex-col gap-3 rounded-lg border bg-card p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex flex-wrap items-center gap-2">
                      <Badge tone={pair.score >= 90 ? "warning" : "info"}>
                        {pair.score}% alike
                      </Badge>
                      {pair.reasons.map((reason) => (
                        <Badge key={reason} tone="neutral">
                          {REASON_LABELS[reason]}
                        </Badge>
                      ))}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setTarget(pair);
                        setOpen(true);
                      }}
                    >
                      <Merge aria-hidden />
                      Merge
                      <span className="sr-only">
                        {" "}
                        {pair.customers[0].name} and {pair.customers[1].name}
                      </span>
                    </Button>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Side side={pair.customers[keep]} keep />
                    <Side side={pair.customers[keep === 0 ? 1 : 0]} keep={false} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="md:max-w-2xl">
          {target ? (
            <MergeForm
              key={`${target.customers[0].id}:${target.customers[1].id}`}
              pair={target}
              onDone={() => setOpen(false)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
