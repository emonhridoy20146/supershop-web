"use client";

import {
  milliQty,
  PLANOGRAM_SLOT_STATUS_LABELS,
  PLANOGRAM_SLOT_STATUSES,
  type PlanogramSlotDto,
  type PlanogramSlotStatus,
  type UnplacedItemDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { ClipboardCheck, PackageCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { parseAsString, parseAsStringLiteral, useQueryState } from "nuqs";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Qty } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { PLANOGRAM, shelfKeys, useCompliance, useFixtureChoices } from "./api";
import { SLOT_STATUS_ACTIONS, SLOT_STATUS_TONES, slotText } from "./planogram-model";

/**
 * CAT-17 (D-186): the shelf report — every slot of the branch against the stock on hand: fill
 * it, it is out, or there is more than the shelves take — and the stocked items with no slot.
 */

const crumbs = [
  { label: "Inventory", href: "/inventory" },
  { label: "Planogram", href: PLANOGRAM },
];

function StatusBadge({ status }: { status: PlanogramSlotStatus }) {
  return <Badge tone={SLOT_STATUS_TONES[status]}>{PLANOGRAM_SLOT_STATUS_LABELS[status]}</Badge>;
}

function SlotPlace({ slot }: { slot: PlanogramSlotDto }) {
  return (
    <span className="flex flex-col">
      <Link href={`${PLANOGRAM}/${slot.fixture.id}`} className="font-mono underline">
        {slot.fixture.code}
      </Link>
      <span className="text-xs text-muted-foreground">
        {slot.aisle ? `Aisle ${slot.aisle} · ` : ""}
        {slotText(slot)}
      </span>
    </span>
  );
}

const statusValues = ["", ...PLANOGRAM_SLOT_STATUSES] as const;

export function ShelfReport() {
  const [status, setStatus] = useQueryState(
    "status",
    parseAsStringLiteral(statusValues).withDefault(""),
  );
  const [fixtureId, setFixtureId] = useQueryState("fixture", parseAsString.withDefault(""));
  const fixtures = useFixtureChoices();
  const report = useCompliance({
    ...(fixtureId ? { fixtureId } : {}),
    ...(status ? { status } : {}),
  });
  const header = (
    <PageHeader
      title="Shelf report"
      description="Every slot against the stock on hand: what to fill, what is out, and where there is more than the shelves take."
      breadcrumbs={[...crumbs, { label: "Shelf report" }]}
    />
  );
  const filtered = status !== "" || fixtureId !== "";
  const filters = (
    <FilterBar
      filters={[
        {
          key: "status",
          label: "Status",
          value: status,
          options: [
            { value: "", label: "Any status" },
            ...PLANOGRAM_SLOT_STATUSES.map((value) => ({
              value,
              label: PLANOGRAM_SLOT_STATUS_LABELS[value],
            })),
          ],
          onChange: (value) => void setStatus(value as PlanogramSlotStatus | ""),
        },
      ]}
      extra={
        <div className="w-full sm:w-56">
          <SelectControl
            id="report-fixture"
            ariaLabel="Fixture"
            value={fixtureId}
            onChange={(value) => void setFixtureId(value)}
            options={(fixtures.data ?? []).map((fixture) => ({
              value: fixture.id,
              label: `${fixture.code} · ${fixture.name}`,
            }))}
            placeholder="Every fixture"
            noneLabel="Every fixture"
          />
        </div>
      }
      activeCount={(status ? 1 : 0) + (fixtureId ? 1 : 0)}
      onClear={() => {
        void setStatus("");
        void setFixtureId("");
      }}
    />
  );
  if (report.isPending)
    return (
      <>
        {header}
        <PageSkeleton rows={6} />
      </>
    );
  if (report.isError)
    return (
      <>
        {header}
        <ErrorState error={report.error} onRetry={() => void report.refetch()} />
      </>
    );
  const { counts, slots } = report.data;
  return (
    <>
      {header}
      <div className="flex flex-col gap-4">
        <ul aria-label="Slots by status" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {PLANOGRAM_SLOT_STATUSES.map((value) => (
            <li key={value}>
              <button
                type="button"
                aria-pressed={status === value}
                onClick={() => void setStatus(status === value ? "" : value)}
                className="flex w-full flex-col gap-1 rounded-lg border bg-card p-4 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-pressed:border-primary"
              >
                <span className="text-sm text-muted-foreground">
                  {PLANOGRAM_SLOT_STATUS_LABELS[value]}
                </span>
                <span className="text-2xl font-semibold tabular-nums">{counts[value]}</span>
              </button>
            </li>
          ))}
        </ul>
        {filters}
        {slots.length === 0 ? (
          <EmptyState
            icon={ClipboardCheck}
            title={filtered ? "No slots match" : "No items on the shelves yet"}
            description={
              filtered
                ? "Try another status or fixture, or clear the filters."
                : "Place items on the fixtures' shelves; the report then shows what to fill."
            }
            action={
              filtered ? undefined : (
                <Button asChild variant="outline">
                  <Link href={PLANOGRAM}>Open the planogram</Link>
                </Button>
              )
            }
          />
        ) : (
          <>
            <ul aria-label="Shelf report" className="flex flex-col gap-3 md:hidden">
              {slots.map((slot) => (
                <li key={slot.id} className="flex flex-col gap-2 rounded-lg border bg-card p-4">
                  <div className="flex items-start justify-between gap-2">
                    <SlotPlace slot={slot} />
                    <StatusBadge status={slot.status} />
                  </div>
                  <Link href={`/inventory/stock/${slot.variant.id}`} className="underline">
                    {slot.variant.name}
                  </Link>
                  <dl className="grid grid-cols-3 gap-2 text-sm">
                    <div>
                      <dt className="text-xs text-muted-foreground">On hand</dt>
                      <dd>
                        <Qty value={milliQty(slot.onHandMilli)} unit={slot.variant.unitCode} />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Fill below</dt>
                      <dd>
                        <Qty
                          value={milliQty(slot.effectiveMinDisplayMilli)}
                          unit={slot.variant.unitCode}
                        />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Shelves hold</dt>
                      <dd>
                        <Qty
                          value={milliQty(slot.branchCapacityMilli)}
                          unit={slot.variant.unitCode}
                        />
                      </dd>
                    </div>
                  </dl>
                  <p className="text-xs text-muted-foreground">
                    {SLOT_STATUS_ACTIONS[slot.status]}
                  </p>
                </li>
              ))}
            </ul>
            <Card className="hidden md:block">
              <CardContent className="pt-6">
                <Table>
                  <caption className="sr-only">Shelf report</caption>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>Where</TableHead>
                      <TableHead>Item</TableHead>
                      <TableHead className="text-right">On hand</TableHead>
                      <TableHead className="text-right">Fill below</TableHead>
                      <TableHead className="text-right">Shelves hold</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {slots.map((slot) => (
                      <TableRow key={slot.id}>
                        <TableCell>
                          <SlotPlace slot={slot} />
                        </TableCell>
                        <TableCell>
                          <span className="flex flex-col">
                            <Link
                              href={`/inventory/stock/${slot.variant.id}`}
                              className="underline"
                            >
                              {slot.variant.name}
                            </Link>
                            <span className="font-mono text-xs text-muted-foreground">
                              {slot.variant.sku}
                            </span>
                          </span>
                        </TableCell>
                        <TableCell className="text-right">
                          <Qty value={milliQty(slot.onHandMilli)} unit={slot.variant.unitCode} />
                        </TableCell>
                        <TableCell className="text-right">
                          <Qty
                            value={milliQty(slot.effectiveMinDisplayMilli)}
                            unit={slot.variant.unitCode}
                          />
                        </TableCell>
                        <TableCell className="text-right">
                          <Qty
                            value={milliQty(slot.branchCapacityMilli)}
                            unit={slot.variant.unitCode}
                          />
                        </TableCell>
                        <TableCell>
                          <span className="flex flex-col items-start gap-1">
                            <StatusBadge status={slot.status} />
                            <span className="text-xs text-muted-foreground">
                              {SLOT_STATUS_ACTIONS[slot.status]}
                            </span>
                          </span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </>
  );
}

const unplacedColumns: ColumnDef<UnplacedItemDto>[] = [
  {
    id: "sku",
    header: "SKU",
    cell: ({ row }) => <span className="font-mono">{row.original.variant.sku}</span>,
    meta: { label: "SKU", sortField: "sku", csv: (item) => item.variant.sku },
  },
  {
    id: "name",
    header: "Item",
    cell: ({ row }) => row.original.variant.name,
    meta: { label: "Item", sortField: "name", csv: (item) => item.variant.name },
  },
  {
    id: "onHand",
    header: "On hand",
    cell: ({ row }) => (
      <Qty value={milliQty(row.original.onHandMilli)} unit={row.original.variant.unitCode} />
    ),
    meta: {
      label: "On hand",
      sortField: "onHand",
      align: "right",
      csv: (item) => String(item.onHandMilli),
    },
  },
];

/** Stocked items that have no slot on any fixture of the branch. */
export function UnplacedList() {
  const router = useRouter();
  const screen = useListScreen<UnplacedItemDto>({
    screen: "inventory.planogram.unplaced",
    path: "/planogram/unplaced",
    queryKey: (query) => [...shelfKeys.unplaced, query],
    sort: "-onHand",
  });
  return (
    <>
      <PageHeader
        title="Not on a shelf"
        description="Items with stock at this branch that no fixture has a place for. Give them a slot so staff know where they go."
        breadcrumbs={[...crumbs, { label: "Not on a shelf" }]}
      />
      <DataTable
        {...screen.tableProps}
        columns={unplacedColumns}
        getRowId={(item) => item.variant.id}
        onOpen={(item) => router.push(`/inventory/stock/${item.variant.id}`)}
        caption="Items not on a shelf"
        exportName="not-on-a-shelf"
        renderCard={(item) => (
          <div className="flex flex-col gap-1">
            <span className="font-mono text-sm">{item.variant.sku}</span>
            <span>{item.variant.name}</span>
            <span className="text-sm text-muted-foreground">
              <Qty value={milliQty(item.onHandMilli)} unit={item.variant.unitCode} /> on hand
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={PackageCheck}
            title="Every stocked item has a place"
            description="Each item with stock at this branch sits on a fixture's shelf."
          />
        }
      />
    </>
  );
}
