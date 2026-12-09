"use client";

import { formatBDT, milliQty, paisa, type RepackDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import Link from "next/link";
import { DocumentPage } from "@/components/document-page";
import { Money, Qty } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { inventoryKeys } from "./api";
import { itemName } from "./item-name";

/** CAT-10: one posted repack with the cost carried into each product made. */
export function RepackPage({ id }: { id: string }) {
  const { can } = useSession();
  const repack = useQuery({
    queryKey: inventoryKeys.document("repacks", id),
    queryFn: () => api.get<RepackDto>(`/repacks/${id}`),
  });
  const crumbs = [{ label: "Repacking", href: "/inventory/repacks" }];
  if (repack.isPending || repack.isError)
    return (
      <>
        <PageHeader title="Repack" breadcrumbs={crumbs} />
        {repack.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={repack.error} onRetry={() => void repack.refetch()} />
        )}
      </>
    );
  const data = repack.data;
  const showCost = can("cost.view");
  const unit = data.input.variant.unitCode;
  return (
    <DocumentPage
      title={<span className="font-mono">{data.number}</span>}
      breadcrumbs={[...crumbs, { label: data.number }]}
      facts={[
        { label: "Date", value: formatDate(data.businessDate) },
        { label: "Location", value: `${data.location.code} · ${data.location.name}` },
        { label: "Wastage", value: <Qty value={milliQty(data.wastageMilli)} unit={unit} /> },
      ]}
      primaryAction={
        can("label.print") ? (
          <Button asChild>
            <Link href={`/products/labels?repack=${data.id}`}>
              <Printer aria-hidden />
              Print labels
            </Link>
          </Button>
        ) : undefined
      }
      tabs={[
        {
          value: "lines",
          label: "Used and made",
          content: (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
                <span className="flex flex-col">
                  <span className="text-xs text-muted-foreground">Used</span>
                  <Link
                    href={`/inventory/stock/${data.input.variant.id}`}
                    className="font-medium hover:underline"
                  >
                    {itemName(data.input.variant)}
                  </Link>
                  <span className="font-mono text-xs text-muted-foreground">
                    {data.input.variant.sku}
                    {data.input.batch?.batchNo ? ` · batch ${data.input.batch.batchNo}` : ""}
                  </span>
                </span>
                <span className="flex flex-col items-end">
                  <Qty
                    value={milliQty(data.input.qtyMilli)}
                    unit={unit}
                    className="text-lg font-semibold"
                  />
                  {showCost && data.input.valuePaisa !== undefined ? (
                    <Money
                      value={paisa(data.input.valuePaisa)}
                      className="text-sm text-muted-foreground"
                    />
                  ) : null}
                </span>
              </div>
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <caption className="sr-only">Products made</caption>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>Made</TableHead>
                      <TableHead className="text-right">Units</TableHead>
                      <TableHead className="text-right">Each holds</TableHead>
                      {showCost ? <TableHead className="text-right">Unit cost</TableHead> : null}
                      {showCost ? <TableHead className="text-right">Value</TableHead> : null}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.outputs.map((output) => (
                      <TableRow key={output.variant.id}>
                        <TableCell>
                          <div className="flex min-w-40 flex-col">
                            <Link
                              href={`/inventory/stock/${output.variant.id}`}
                              className="font-medium hover:underline"
                            >
                              {itemName(output.variant)}
                            </Link>
                            <span className="font-mono text-xs text-muted-foreground">
                              {output.variant.sku}
                              {output.batch?.batchNo ? ` · batch ${output.batch.batchNo}` : ""}
                              {output.batch?.expiryDate
                                ? ` · expires ${formatDate(output.batch.expiryDate)}`
                                : ""}
                              {output.mrpPaisa !== null
                                ? ` · MRP ${formatBDT(paisa(output.mrpPaisa))}`
                                : ""}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <Qty value={milliQty(output.qtyMilli)} unit={output.variant.unitCode} />
                        </TableCell>
                        <TableCell className="text-right">
                          <Qty value={milliQty(output.contentMilli)} unit={unit} />
                        </TableCell>
                        {showCost ? (
                          <TableCell className="text-right">
                            {output.unitCostPaisa === undefined ? (
                              "—"
                            ) : (
                              <Money value={paisa(output.unitCostPaisa)} />
                            )}
                          </TableCell>
                        ) : null}
                        {showCost ? (
                          <TableCell className="text-right">
                            {output.valuePaisa === undefined ? (
                              "—"
                            ) : (
                              <Money value={paisa(output.valuePaisa)} />
                            )}
                          </TableCell>
                        ) : null}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {data.notes ? (
                <p className="text-sm text-muted-foreground">Notes: {data.notes}</p>
              ) : null}
              <p className="text-sm text-muted-foreground">
                Posted {formatDateTime(data.createdAt)}
                {data.createdBy ? ` by ${data.createdBy.name}` : ""}
              </p>
            </div>
          ),
        },
      ]}
      timeline={{ entityType: "repack", entityId: data.id }}
    />
  );
}
