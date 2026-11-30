"use client";

import {
  addPaisa,
  formatQty,
  lineAmount,
  milliQty,
  paisa,
  uuidv7,
  type MilliQty,
  type ReorderSuggestionDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { ClipboardPlus, PackageSearch } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import { api } from "@/lib/api";
import { usePurchasingMutation } from "./api";

export const REORDER_REASON_LABELS: Readonly<Record<ReorderSuggestionDto["reason"], string>> = {
  out_of_stock: "Out of stock",
  below_minimum: "Below minimum",
  below_reorder_point: "Running low",
};

const REASON_TONE = {
  out_of_stock: "destructive",
  below_minimum: "warning",
  below_reorder_point: "info",
} as const;

export interface SupplierGroup {
  readonly key: string;
  readonly supplier: ReorderSuggestionDto["supplier"];
  readonly rows: readonly ReorderSuggestionDto[];
}

/** Suggestions by supplier (one purchase order each); those without a supplier last. */
export function groupBySupplier(rows: readonly ReorderSuggestionDto[]): SupplierGroup[] {
  const groups = new Map<string, SupplierGroup>();
  for (const row of rows) {
    const key = row.supplier?.id ?? "none";
    const group = groups.get(key);
    groups.set(key, {
      key,
      supplier: row.supplier,
      rows: [...(group?.rows ?? []), row],
    });
  }
  return [...groups.values()].sort((a, b) =>
    a.supplier === null
      ? 1
      : b.supplier === null
        ? -1
        : a.supplier.name.localeCompare(b.supplier.name, "en"),
  );
}

/** The purchase-order lines for the chosen rows, at the last cost (the PO can be edited after). */
export function orderLines(
  rows: readonly ReorderSuggestionDto[],
  chosen: Readonly<Record<string, MilliQty | null>>,
): { variantId: string; qtyMilli: MilliQty; costPaisa: number }[] {
  return rows.flatMap((row) => {
    const qty = chosen[row.variant.id];
    return qty && qty > 0
      ? [{ variantId: row.variant.id, qtyMilli: qty, costPaisa: row.lastCostPaisa ?? 0 }]
      : [];
  });
}

function SupplierCard({ group, branchName }: { group: SupplierGroup; branchName: string }) {
  const router = useRouter();
  const { can } = useSession();
  const mutation = usePurchasingMutation();
  const [chosen, setChosen] = useState<Record<string, MilliQty | null>>(() =>
    Object.fromEntries(group.rows.map((row) => [row.variant.id, milliQty(row.suggestedQtyMilli)])),
  );
  const lines = orderLines(group.rows, chosen);
  const estimate = addPaisa(
    ...lines.map((line) => lineAmount(paisa(line.costPaisa), line.qtyMilli)),
  );
  const create = () => {
    if (!group.supplier) return;
    if (lines.length === 0) return toast.error("Choose at least one product");
    mutation
      .mutateAsync({
        method: "post",
        path: "/purchase-orders",
        body: {
          id: uuidv7(),
          supplierId: group.supplier.id,
          notes: "From reorder suggestions",
          lines,
        },
      })
      .then(
        (saved) => {
          const order = saved as { id: string; number?: string | null };
          toast.success("Draft purchase order created");
          router.push(`/purchasing/orders/${order.id}`);
        },
        (error: unknown) => toast.error(errorMessage(error)),
      );
  };
  const title = group.supplier ? group.supplier.name : "No supplier set";
  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <CardTitle className="text-base">
            {group.supplier ? (
              <Link href={`/suppliers/${group.supplier.id}`} className="hover:underline">
                {title}
              </Link>
            ) : (
              title
            )}
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            {group.rows.length} product{group.rows.length === 1 ? "" : "s"}
            {group.supplier ? (
              <>
                {" "}
                · {lines.length} chosen, about <Money value={estimate} /> at the last cost
              </>
            ) : (
              " · set a supplier on these products to order them"
            )}
          </p>
        </div>
        {group.supplier && can("po.create") ? (
          <Button
            onClick={create}
            disabled={mutation.isPending || lines.length === 0}
            aria-busy={mutation.isPending}
          >
            <ClipboardPlus aria-hidden />
            Create purchase order
            <span className="sr-only">
              {" "}
              for {title} at {branchName}
            </span>
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <Table>
            <caption className="sr-only">Reorder suggestions from {title}</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {group.supplier ? (
                  <TableHead className="w-10">
                    <span className="sr-only">Order</span>
                  </TableHead>
                ) : null}
                <TableHead>Product</TableHead>
                <TableHead className="text-right">On hand</TableHead>
                <TableHead className="text-right">On order</TableHead>
                <TableHead className="text-right">Sells a day</TableHead>
                <TableHead className="text-right">Lead time</TableHead>
                <TableHead className="w-36 text-right">Order</TableHead>
                <TableHead className="text-right">Last cost</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {group.rows.map((row) => {
                const on = chosen[row.variant.id] !== undefined;
                return (
                  <TableRow key={row.variant.id}>
                    {group.supplier ? (
                      <TableCell>
                        <Checkbox
                          aria-label={`Order ${row.variant.name}`}
                          checked={on}
                          onCheckedChange={(checked) =>
                            setChosen((current) => {
                              const next = { ...current };
                              if (checked === true)
                                next[row.variant.id] = milliQty(row.suggestedQtyMilli);
                              else delete next[row.variant.id];
                              return next;
                            })
                          }
                        />
                      </TableCell>
                    ) : null}
                    <TableCell>
                      <span className="flex flex-col gap-1">
                        <Link
                          href={`/inventory/stock/${row.variant.id}`}
                          className="font-medium hover:underline"
                        >
                          {row.variant.name}
                        </Link>
                        <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span className="font-mono">{row.variant.sku}</span>
                          <Badge tone={REASON_TONE[row.reason]}>
                            {REORDER_REASON_LABELS[row.reason]}
                          </Badge>
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatQty(milliQty(row.onHandMilli))}
                      {row.minQtyMilli !== null ? (
                        <span className="block text-xs text-muted-foreground">
                          min {formatQty(milliQty(row.minQtyMilli))}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatQty(milliQty(row.onOrderMilli))}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatQty(milliQty(row.dailySalesMilli))}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{row.leadTimeDays} d</TableCell>
                    <TableCell>
                      {group.supplier && on ? (
                        <QtyInput
                          aria-label={`Quantity of ${row.variant.name} to order`}
                          value={chosen[row.variant.id] ?? null}
                          onChange={(value) =>
                            setChosen((current) => ({ ...current, [row.variant.id]: value }))
                          }
                          unit="units"
                          allowsFraction={row.suggestedQtyMilli % 1000 !== 0}
                        />
                      ) : (
                        <span className="block text-right tabular-nums">
                          {formatQty(milliQty(row.suggestedQtyMilli))}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {row.lastCostPaisa !== null ? (
                        <Money value={paisa(row.lastCostPaisa)} />
                      ) : (
                        "—"
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}

/** PUR-04: what to order for the acting branch, from sales, stock, minimums and lead times. */
export function ReorderSuggestions() {
  const { activeBranch } = useSession();
  const suggestions = useQuery({
    queryKey: ["purchasing", "reorder", activeBranch?.id ?? null],
    queryFn: () =>
      api.get<ReorderSuggestionDto[]>("/reorder-suggestions", {
        query: activeBranch ? { branchId: activeBranch.id } : {},
      }),
  });
  const groups = groupBySupplier(suggestions.data ?? []);
  const branchName = activeBranch ? `${activeBranch.code} · ${activeBranch.name}` : "this branch";
  return (
    <>
      <PageHeader
        title="Reorder suggestions"
        description={`What ${branchName} should order now: products out of stock, under their minimum, or that will run out before a new delivery arrives. Quantities cover the lead time and the cover days, in whole packs.`}
      />
      {suggestions.isPending ? (
        <PageSkeleton />
      ) : suggestions.isError ? (
        <ErrorState error={suggestions.error} onRetry={() => void suggestions.refetch()} />
      ) : groups.length === 0 ? (
        <EmptyState
          icon={PackageSearch}
          title="Nothing to order"
          description="Every product has enough stock for its lead time and cover days."
        />
      ) : (
        <div className="flex flex-col gap-4">
          {groups.map((group) => (
            <SupplierCard key={group.key} group={group} branchName={branchName} />
          ))}
        </div>
      )}
    </>
  );
}
