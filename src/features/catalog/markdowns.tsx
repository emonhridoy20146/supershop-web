"use client";

import {
  formatQty,
  milliQty,
  paisa,
  uuidv7,
  type MarkdownSuggestionDto,
  type Paisa,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgePercent, CalendarClock, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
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
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { savedMessage, statusOf } from "./price-change-model";

/** "3 days left", "Expires today", "1 day left". */
export function daysLeftText(daysLeft: number): string {
  if (daysLeft <= 0) return "Expires today";
  return `${daysLeft} day${daysLeft === 1 ? "" : "s"} left`;
}

function ApplyForm({ row, onDone }: { row: MarkdownSuggestionDto; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [id] = useState(() => uuidv7());
  const [price, setPrice] = useState<Paisa | null>(paisa(row.suggestedPricePaisa));
  const [reason, setReason] = useState(`Near expiry: ${daysLeftText(row.daysLeft).toLowerCase()}`);
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: (body: unknown) => api.post<unknown>("/markdown-suggestions/apply", body),
    onSuccess: () =>
      Promise.all(
        [["markdowns"], ["products"], ["price-list"], ["catalog"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
  const submit = () => {
    if (price === null) return setError("Enter the new price");
    if (price >= row.pricePaisa) return setError("A markdown must be lower than the price now");
    setError(null);
    mutation.mutate(
      {
        id,
        variantId: row.variant.id,
        branchId: row.branch.id,
        pricePaisa: price,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      },
      {
        onSuccess: (saved) => {
          toast.success(
            savedMessage(
              statusOf(saved) ?? "applied",
              `${row.variant.name} now sells for less at ${row.branch.code}`,
            ).text,
          );
          onDone();
        },
        onError: (failure) => setError(errorMessage(failure)),
      },
    );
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
        <DialogTitle>Mark down {row.variant.name}</DialogTitle>
        <DialogDescription>
          The price at {row.branch.code} · {row.branch.name} changes now, for every unit on the
          shelf, until you change it back.
        </DialogDescription>
      </DialogHeader>
      <FormError message={error} />
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <dt className="text-muted-foreground">Price now</dt>
        <dd className="text-right">
          <Money value={paisa(row.pricePaisa)} />
        </dd>
        <dt className="text-muted-foreground">Suggested ({row.markdownPercent}% off)</dt>
        <dd className="text-right">
          <Money value={paisa(row.suggestedPricePaisa)} />
        </dd>
        <dt className="text-muted-foreground">Average cost</dt>
        <dd className="text-right">
          {row.avgCostPaisa !== null ? <Money value={paisa(row.avgCostPaisa)} /> : "—"}
        </dd>
      </dl>
      <Field id="markdown-price" label="New price" required>
        <MoneyInput id="markdown-price" value={price} onChange={setPrice} />
      </Field>
      <Field id="markdown-reason" label="Reason">
        <Input
          id="markdown-reason"
          maxLength={300}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {mutation.isPending ? "Applying…" : "Apply markdown"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** PRC-09: batches close to expiry with a suggested lower price, applied in one click. */
export function MarkdownSuggestions() {
  const { can, me, activeBranch } = useSession();
  const [branch, setBranch] = useState(activeBranch?.id ?? "");
  const [target, setTarget] = useState<MarkdownSuggestionDto | null>(null);
  const [open, setOpen] = useState(false);
  const rows = useQuery({
    queryKey: ["markdowns", branch],
    queryFn: () =>
      api.get<MarkdownSuggestionDto[]>("/markdown-suggestions", {
        query: branch ? { branchId: branch } : {},
      }),
  });
  const mayApply = can("product.price.update");
  const list = [...(rows.data ?? [])].sort((a, b) => a.daysLeft - b.daysLeft);
  return (
    <>
      <PageHeader
        title="Near-expiry markdowns"
        description="Batches that expire soon, with a lower price that sells them first. The nearer the date, the bigger the markdown."
      />
      <div className="flex flex-col gap-4">
        <div className="w-full sm:w-72">
          <SelectControl
            id="markdown-branch"
            ariaLabel="Branch"
            value={branch}
            onChange={setBranch}
            placeholder="Every branch"
            noneLabel="Every branch"
            options={me.branches.map((entry) => ({
              value: entry.id,
              label: `${entry.code} · ${entry.name}`,
            }))}
          />
        </div>
        {rows.isPending ? (
          <PageSkeleton />
        ) : rows.isError ? (
          <ErrorState error={rows.error} onRetry={() => void rows.refetch()} />
        ) : list.length === 0 ? (
          <EmptyState
            icon={CalendarClock}
            title="Nothing near expiry"
            description="No batch on the shelf expires within the near-expiry days set in the stock rules."
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <caption className="sr-only">Near-expiry markdowns</caption>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Product</TableHead>
                  <TableHead>Batch</TableHead>
                  <TableHead>Expires</TableHead>
                  <TableHead className="text-right">On shelf</TableHead>
                  <TableHead className="text-right">Price now</TableHead>
                  <TableHead className="text-right">Suggested</TableHead>
                  {mayApply ? (
                    <TableHead className="w-28">
                      <span className="sr-only">Apply</span>
                    </TableHead>
                  ) : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.map((row) => (
                  <TableRow key={`${row.batch.id}:${row.branch.id}`}>
                    <TableCell>
                      <span className="flex flex-col">
                        <Link
                          href={`/inventory/stock/${row.variant.id}`}
                          className="font-medium hover:underline"
                        >
                          {row.variant.name}
                        </Link>
                        <span className="text-xs text-muted-foreground">
                          <span className="font-mono">{row.variant.sku}</span> · {row.branch.code}
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="font-mono text-sm">{row.batch.batchNo ?? "—"}</TableCell>
                    <TableCell>
                      <span className="flex flex-col">
                        <span className="whitespace-nowrap">
                          {formatDate(row.batch.expiryDate)}
                        </span>
                        <Badge tone={row.daysLeft <= 3 ? "destructive" : "warning"}>
                          {daysLeftText(row.daysLeft)}
                        </Badge>
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatQty(milliQty(row.qtyMilli))}
                    </TableCell>
                    <TableCell className="text-right">
                      <Money value={paisa(row.pricePaisa)} />
                    </TableCell>
                    <TableCell className="text-right">
                      <span className="flex flex-col items-end gap-1">
                        <span className="font-medium">
                          <Money value={paisa(row.suggestedPricePaisa)} />
                        </span>
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          {row.markdownPercent}% off
                          {row.belowCost ? (
                            <Badge tone="warning">
                              <TriangleAlert aria-hidden />
                              Below cost
                            </Badge>
                          ) : null}
                        </span>
                      </span>
                    </TableCell>
                    {mayApply ? (
                      <TableCell>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setTarget(row);
                            setOpen(true);
                          }}
                        >
                          <BadgePercent aria-hidden />
                          Mark down
                          <span className="sr-only"> {row.variant.name}</span>
                        </Button>
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          {target ? (
            <ApplyForm
              key={`${target.batch.id}:${target.branch.id}`}
              row={target}
              onDone={() => setOpen(false)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
