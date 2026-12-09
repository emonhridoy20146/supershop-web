"use client";

import {
  formatQty,
  milliQty,
  type BinDetailDto,
  type UnbinnedStockLineDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { ArrowRightLeft, Inbox, PackagePlus, Pencil } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { DocumentPage } from "@/components/document-page";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useSession } from "@/features/auth/session";
import { itemName } from "@/features/inventory/item-name";
import { api } from "@/lib/api";
import { binPlace, stockLineText, warehouseKeys } from "./api";
import type { BinDialogState } from "./bin-dialogs";
import { BinFill } from "./bin-parts";

// Moving stock and editing the bin bring their forms; they load when a dialog opens (05 §11).
const BinDialog = dynamic(async () => (await import("./bin-dialogs")).BinDialog);

/** WMS-02: one bin — where it is, how full, and each product and batch in it. */
export function BinPage({ id }: { id: string }) {
  const { can } = useSession();
  const bin = useQuery({
    queryKey: warehouseKeys.bin(id),
    queryFn: () => api.get<BinDetailDto>(`/bins/${encodeURIComponent(id)}`),
  });
  const data = bin.data;
  const dock = useQuery({
    queryKey: warehouseKeys.unbinned(data?.location.id ?? ""),
    queryFn: () =>
      api.list<UnbinnedStockLineDto>("/bins/unbinned", {
        query: { locationId: data?.location.id, pageSize: 100 },
      }),
    enabled: Boolean(data) && can("putaway.perform"),
  });
  const [dialog, setDialog] = useState<BinDialogState | null>(null);
  if (bin.isPending) return <PageSkeleton rows={5} />;
  if (bin.isError) return <ErrorState error={bin.error} onRetry={() => void bin.refetch()} />;
  if (!data) return null;
  const move = can("putaway.perform");
  const waiting = (dock.data?.data ?? []).filter((line) => line.unbinnedMilli > 0);
  return (
    <>
      <DocumentPage
        title={`Bin ${data.code}`}
        breadcrumbs={[{ label: "Warehouse", href: "/warehouse/bins" }, { label: data.code }]}
        status={<StatusBadge status={data.isActive ? "active" : "inactive"} />}
        facts={[
          { label: "Where", value: `${binPlace(data)} · ${data.location.name}` },
          { label: "Holds", value: <BinFill bin={data} /> },
          { label: "Pickers", value: data.isPickable ? "Take from it" : "Reserve only" },
        ]}
        primaryAction={
          can("bin.manage") ? (
            <Button variant="outline" onClick={() => setDialog({ kind: "edit" })}>
              <Pencil aria-hidden />
              Edit
            </Button>
          ) : undefined
        }
        tabs={[
          {
            value: "stock",
            label: "Stock",
            content:
              data.stock.length === 0 ? (
                <EmptyState
                  icon={Inbox}
                  title="Empty bin"
                  description="Put-away fills it, or move stock in from the dock below."
                />
              ) : (
                <Card>
                  <CardContent className="p-0">
                    <ul className="divide-y" aria-label="In this bin">
                      {data.stock.map((line) => (
                        <li
                          key={`${line.variant.id}-${line.batch?.id ?? "none"}`}
                          className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-6"
                        >
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="font-medium">{stockLineText(line)}</span>
                            <span className="font-mono text-xs text-muted-foreground">
                              {line.variant.sku}
                            </span>
                          </span>
                          <span className="tabular-nums">
                            {formatQty(milliQty(line.qtyMilli))} {line.variant.unitCode}
                          </span>
                          {move ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setDialog({ kind: "out", line })}
                            >
                              <ArrowRightLeft aria-hidden />
                              Move<span className="sr-only"> {itemName(line.variant)}</span>
                            </Button>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              ),
          },
          ...(move
            ? [
                {
                  value: "dock",
                  label: `At the dock${waiting.length > 0 ? ` (${waiting.length})` : ""}`,
                  content: dock.isPending ? (
                    <PageSkeleton rows={3} />
                  ) : dock.isError ? (
                    <ErrorState error={dock.error} onRetry={() => void dock.refetch()} />
                  ) : waiting.length === 0 ? (
                    <EmptyState
                      icon={PackagePlus}
                      title="Nothing at the dock"
                      description={`All stock in ${data.location.name} is in its bins.`}
                    />
                  ) : (
                    <Card>
                      <CardContent className="p-0">
                        <ul className="divide-y" aria-label="At the dock">
                          {waiting.map((line) => (
                            <li
                              key={`${line.variant.id}-${line.batch?.id ?? "none"}`}
                              className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-6"
                            >
                              <span className="flex min-w-0 flex-1 flex-col">
                                <span className="font-medium">{stockLineText(line)}</span>
                                <span className="text-xs text-muted-foreground">
                                  {formatQty(milliQty(line.unbinnedMilli))} {line.variant.unitCode}{" "}
                                  in no bin
                                </span>
                              </span>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setDialog({ kind: "in", line })}
                              >
                                <PackagePlus aria-hidden />
                                Put in {data.code}
                                <span className="sr-only"> {itemName(line.variant)}</span>
                              </Button>
                            </li>
                          ))}
                        </ul>
                      </CardContent>
                    </Card>
                  ),
                },
              ]
            : []),
        ]}
        timeline={{ entityType: "bin", entityId: data.id }}
      />
      {dialog ? <BinDialog bin={data} dialog={dialog} onClose={() => setDialog(null)} /> : null}
    </>
  );
}
