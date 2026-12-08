"use client";

import {
  LABEL_SCALE_STATE_LABELS,
  LABEL_SCALE_STATES,
  LABEL_SCALE_VENDOR_LABELS,
  LABEL_SCALE_VENDORS,
  type LabelScaleDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, Scale } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { useListScreen } from "@/features/settings/list-screen";
import { scaleKeys } from "./api";
import { capacityText, loadText, scaleHref, STATE_TONES, whereText } from "./model";
import { ScaleDialog } from "./scale-form";

export function ScaleStateBadge({ scale }: { scale: Pick<LabelScaleDto, "state"> }) {
  return <Badge tone={STATE_TONES[scale.state]}>{LABEL_SCALE_STATE_LABELS[scale.state]}</Badge>;
}

const makeText = (scale: LabelScaleDto) =>
  [LABEL_SCALE_VENDOR_LABELS[scale.vendor], scale.model].filter(Boolean).join(" ");

const listText = (scale: LabelScaleDto) =>
  scale.current ? capacityText(scale.current.pluCount, scale.pluCapacity) : "Not worked out yet";

const columns: ColumnDef<LabelScaleDto>[] = [
  {
    id: "code",
    header: "Scale",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span className="font-mono font-medium">{row.original.code}</span>
        <span className="text-sm text-muted-foreground">{row.original.name}</span>
      </span>
    ),
    meta: { label: "Scale", sortField: "code", csv: (scale) => `${scale.code} ${scale.name}` },
  },
  {
    id: "state",
    header: "State",
    cell: ({ row }) => <ScaleStateBadge scale={row.original} />,
    meta: { label: "State", csv: (scale) => LABEL_SCALE_STATE_LABELS[scale.state] },
  },
  {
    id: "make",
    header: "Make",
    cell: ({ row }) => makeText(row.original),
    meta: { label: "Make", lowPriority: true, csv: makeText },
  },
  {
    id: "where",
    header: "Where",
    cell: ({ row }) => <span className="text-sm">{whereText(row.original)}</span>,
    meta: { label: "Where", lowPriority: true, csv: (scale) => whereText(scale) },
  },
  {
    id: "list",
    header: "PLU list",
    cell: ({ row }) => listText(row.original),
    meta: { label: "PLU list", csv: listText },
  },
  {
    id: "lastLoadAt",
    header: "Last load",
    cell: ({ row }) => <span className="text-sm">{loadText(row.original.lastLoad)}</span>,
    meta: {
      label: "Last load",
      sortField: "lastLoadAt",
      csv: (scale) => loadText(scale.lastLoad),
    },
  },
];

/** INT-12 (D-217): the branch's label-printing scales and whether each prints today's prices. */
export function LabelScalesList() {
  const router = useRouter();
  const { can } = useSession();
  const manage = can("label_scale.manage");
  const [adding, setAdding] = useState(false);
  const screen = useListScreen<LabelScaleDto>({
    screen: "inventory.label-scales",
    path: "/label-scales",
    queryKey: (query) => [...scaleKeys.list, query],
    sort: "code",
    filters: { state: "", vendor: "", active: "active" },
  });
  const { state, update } = screen;
  const add = manage ? (
    <Button onClick={() => setAdding(true)}>
      <Plus aria-hidden />
      Add a scale
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Label scales"
        description="Scales that weigh and print price labels. Each holds the till's regular price for every SKU with a scale code; a scale that has not loaded today's list prints old prices."
        primaryAction={add}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(scale) => scale.id}
        onOpen={(scale) => router.push(scaleHref(scale.id))}
        caption="Label scales"
        exportName="label-scales"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search code or name",
            }}
            filters={[
              {
                key: "state",
                label: "State",
                value: state.filters.state ?? "",
                options: [
                  { value: "", label: "Any state" },
                  ...LABEL_SCALE_STATES.map((value) => ({
                    value,
                    label: LABEL_SCALE_STATE_LABELS[value],
                  })),
                ],
                onChange: (value) => update({ state: value }),
              },
              {
                key: "vendor",
                label: "Make",
                value: state.filters.vendor ?? "",
                options: [
                  { value: "", label: "Any make" },
                  ...LABEL_SCALE_VENDORS.map((value) => ({
                    value,
                    label: LABEL_SCALE_VENDOR_LABELS[value],
                  })),
                ],
                onChange: (vendor) => update({ vendor }),
              },
              {
                key: "active",
                label: "In use",
                value: state.filters.active ?? "active",
                options: [
                  { value: "active", label: "In use" },
                  { value: "inactive", label: "Switched off" },
                  { value: "all", label: "All" },
                ],
                onChange: (active) => update({ active }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(scale) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">
                <span className="font-mono">{scale.code}</span> · {scale.name}
              </span>
              <ScaleStateBadge scale={scale} />
            </div>
            <span className="text-sm text-muted-foreground">
              {makeText(scale)} · {listText(scale)}
            </span>
            <span className="text-sm text-muted-foreground">{loadText(scale.lastLoad)}</span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Scale}
            title={screen.filtered ? "No scales match" : "No label scales yet"}
            description={
              screen.filtered
                ? "Try another state or make, or clear the filters."
                : "Add the counter scales that print price labels, so they always carry the till's prices."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
      {adding ? (
        <ScaleDialog
          scale={null}
          onClose={() => setAdding(false)}
          onSaved={(scale) => router.push(scaleHref(scale.id))}
        />
      ) : null}
    </>
  );
}
