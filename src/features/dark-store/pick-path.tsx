"use client";

import { formatQty, milliQty, type PickPathDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { Ban, Check, Printer, Route } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ApiError, api } from "@/lib/api";
import { darkStoreKeys } from "./board";
import { DARK_STORE } from "./model";

/**
 * ONL-27 (D-209): the walk for one or more orders — each order in its own tote, the bins in
 * walking order, products without a bin at the end.
 */
export function PickPathPage({ orderIds }: { orderIds: readonly string[] }) {
  const path = useQuery({
    queryKey: darkStoreKeys.pickPath(orderIds),
    queryFn: () =>
      api.get<PickPathDto>("/dark-store/pick-path", { query: { orderIds: orderIds.join(",") } }),
    enabled: orderIds.length > 0,
  });
  const crumbs = [
    { label: "Online orders", href: "/online-orders" },
    { label: "Dark store", href: DARK_STORE },
    { label: "Pick path" },
  ];
  const header = (
    <PageHeader
      title="Pick path"
      description="Walk the bins in this order. Each order goes into its own tote."
      breadcrumbs={crumbs}
      primaryAction={
        path.data ? (
          <Button variant="outline" onClick={() => window.print()}>
            <Printer aria-hidden />
            Print
          </Button>
        ) : undefined
      }
    />
  );
  if (orderIds.length === 0)
    return (
      <>
        {header}
        <EmptyState
          icon={Route}
          title="No orders chosen"
          description="Tick the orders to pick together on the dark-store board."
        />
      </>
    );
  if (path.isPending)
    return (
      <>
        {header}
        <PageSkeleton rows={4} />
      </>
    );
  if (path.isError && path.error instanceof ApiError && (path.error.rule || path.error.reason))
    return (
      <>
        {header}
        <EmptyState
          icon={Ban}
          title="These orders cannot be picked now"
          description={path.error.message}
          action={
            <Button asChild variant="outline">
              <Link href={DARK_STORE}>Back to the board</Link>
            </Button>
          }
        />
      </>
    );
  if (path.isError)
    return (
      <>
        {header}
        <ErrorState error={path.error} onRetry={() => void path.refetch()} />
      </>
    );
  const data = path.data;
  return (
    <>
      {header}
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Totes</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-wrap gap-2" aria-label="Totes">
              {data.orders.map((order) => (
                <li key={order.id} className="flex items-center gap-2 rounded-md border px-3 py-2">
                  <Badge tone="info">Tote {order.tote}</Badge>
                  <Link
                    href={`/online-orders/${order.id}`}
                    className="font-mono text-sm hover:underline"
                  >
                    {order.number}
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        {data.stops.length === 0 ? (
          <EmptyState
            icon={Check}
            title="Nothing to pick"
            description="These orders have no lines left to pick."
          />
        ) : (
          <ol className="flex flex-col gap-3" aria-label="Stops in walking order">
            {data.stops.map((stop) => (
              <li key={stop.sequence}>
                <Card>
                  <CardHeader className="flex flex-row flex-wrap items-baseline justify-between gap-2">
                    <CardTitle className="text-base">
                      {stop.sequence}.{" "}
                      {stop.bin ? (
                        <span className="font-mono">{stop.bin.code}</span>
                      ) : (
                        "Not in a bin"
                      )}
                    </CardTitle>
                    {stop.bin ? (
                      <span className="text-sm text-muted-foreground">Zone {stop.bin.zone}</span>
                    ) : (
                      <span className="text-sm text-muted-foreground">
                        Find these on the shelves
                      </span>
                    )}
                  </CardHeader>
                  <CardContent className="p-0">
                    <ul className="divide-y border-t">
                      {stop.lines.map((line) => (
                        <li
                          key={`${line.orderId}-${line.itemId}`}
                          className="flex flex-wrap items-center justify-between gap-2 px-6 py-2 text-sm"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <Badge tone="info">{line.tote}</Badge>
                            <span className="min-w-0">
                              <span className="block break-words">{line.variant.name}</span>
                              <span className="font-mono text-xs text-muted-foreground">
                                {line.variant.sku}
                              </span>
                            </span>
                          </span>
                          <span className="tabular-nums">
                            × {formatQty(milliQty(line.qtyMilli))}
                            {line.pickedMilli !== null ? (
                              <span className="text-muted-foreground">
                                {" "}
                                (picked {formatQty(milliQty(line.pickedMilli))})
                              </span>
                            ) : null}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ol>
        )}
      </div>
    </>
  );
}
