"use client";

import { milliQty } from "@supershop/shared";
import { LayoutGrid } from "lucide-react";
import Link from "next/link";
import { Qty } from "@/components/money";
import { ErrorState } from "@/components/states";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/misc";
import { PLANOGRAM, usePlacements } from "./api";
import { slotText } from "./planogram-model";

/** CAT-17: "where is this item" — every slot it has on the branch's fixtures. */
export function PlacementsCard({
  variantId,
  branchId,
  unitCode,
}: {
  variantId: string;
  branchId: string | null;
  unitCode: string;
}) {
  const placements = usePlacements(variantId, branchId);
  let body;
  if (placements.isPending)
    body = (
      <div className="flex flex-col gap-2">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  else if (placements.isError)
    body = <ErrorState error={placements.error} onRetry={() => void placements.refetch()} />;
  else if (placements.data.length === 0)
    body = (
      <p className="text-sm text-muted-foreground">
        Not on any shelf at this branch.{" "}
        <Link href={PLANOGRAM} className="underline">
          Open the planogram
        </Link>{" "}
        to give it a place.
      </p>
    );
  else
    body = (
      <ul aria-label="Shelf places" className="flex flex-col divide-y">
        {placements.data.map((place) => (
          <li
            key={`${place.fixture.id}-${place.bay}-${place.shelf}-${place.position}`}
            className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
          >
            <span className="flex flex-col">
              <Link href={`${PLANOGRAM}/${place.fixture.id}`} className="font-medium underline">
                {place.fixture.code} · {place.fixture.name}
              </Link>
              <span className="text-sm text-muted-foreground">
                {place.aisle ? `Aisle ${place.aisle} · ` : ""}
                {slotText(place)}
              </span>
            </span>
            <span className="text-sm text-muted-foreground">
              {place.facings} facing{place.facings === 1 ? "" : "s"} · holds{" "}
              <Qty value={milliQty(place.effectiveCapacityMilli)} unit={unitCode} />
            </span>
          </li>
        ))}
      </ul>
    );
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <LayoutGrid className="size-4" aria-hidden />
          On the shelf
        </CardTitle>
        <CardDescription>Where staff and shoppers find it in the shop.</CardDescription>
      </CardHeader>
      <CardContent>{body}</CardContent>
    </Card>
  );
}
