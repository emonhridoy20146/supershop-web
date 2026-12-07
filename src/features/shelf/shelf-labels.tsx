"use client";

import {
  businessDateOf,
  ESL_LABEL_STATUS_LABELS,
  ESL_LABEL_STATUSES,
  paisa,
  type EslLabelDto,
  type EslLabelStatus,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { FileJson, FileSpreadsheet, RefreshCw, Tags } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader, type HeaderAction } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { formatDateTime, formatRelative } from "@/lib/format";
import { shelfKeys, useEslRefresh, useEslSummary } from "./api";
import {
  jsonExportName,
  LABEL_STATUS_TONES,
  labelLocationText,
  onOffer,
  refreshText,
} from "./esl-model";

/**
 * INT-06 (D-186): electronic shelf labels at the branch. Every price, promotion or location
 * change becomes a label update the ESL system picks up; staff see what each label should show
 * and fix the ones that failed.
 */

const RULES_DISPLAY = "/settings/rules#rules-display";

function LabelStatusBadge({ status }: { status: EslLabelStatus }) {
  return <Badge tone={LABEL_STATUS_TONES[status]}>{ESL_LABEL_STATUS_LABELS[status]}</Badge>;
}

function LabelPrice({ entry }: { entry: EslLabelDto }) {
  const { label } = entry;
  return (
    <span className="flex flex-col items-end">
      <Money value={paisa(label.pricePaisa)} className="font-medium" />
      {onOffer(label) ? (
        <span className="text-xs text-muted-foreground">
          was <Money value={paisa(label.regularPricePaisa)} className="line-through" />
        </span>
      ) : null}
      {label.promotion ? (
        <span className="text-xs text-muted-foreground">{label.promotion.name}</span>
      ) : null}
    </span>
  );
}

function LabelItem({ entry }: { entry: EslLabelDto }) {
  const location = labelLocationText(entry.label.location);
  return (
    <span className="flex flex-col">
      <span>{entry.label.name}</span>
      <span className="text-xs text-muted-foreground">
        {location ?? "Not on a shelf"}
        {entry.label.saleBlocked ? " · not sold at the till now" : ""}
      </span>
    </span>
  );
}

function LabelState({ entry }: { entry: EslLabelDto }) {
  return (
    <span className="flex flex-col items-start gap-1">
      <LabelStatusBadge status={entry.status} />
      {entry.failure ? (
        <span className="text-xs text-destructive-strong">{entry.failure}</span>
      ) : null}
    </span>
  );
}

const columns: ColumnDef<EslLabelDto>[] = [
  {
    id: "sku",
    header: "SKU",
    cell: ({ row }) => <span className="font-mono">{row.original.label.sku}</span>,
    meta: { label: "SKU", sortField: "sku", csv: (entry) => entry.label.sku },
  },
  {
    id: "name",
    header: "Label",
    cell: ({ row }) => <LabelItem entry={row.original} />,
    meta: { label: "Label", sortField: "name", csv: (entry) => entry.label.name },
  },
  {
    id: "price",
    header: "Price",
    cell: ({ row }) => <LabelPrice entry={row.original} />,
    meta: { label: "Price", align: "right", csv: (entry) => String(entry.label.pricePaisa) },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <LabelState entry={row.original} />,
    meta: {
      label: "Status",
      csv: (entry) => ESL_LABEL_STATUS_LABELS[entry.status],
    },
  },
  {
    id: "changedAt",
    header: "Changed",
    cell: ({ row }) => formatDateTime(row.original.changedAt),
    meta: {
      label: "Changed",
      sortField: "changedAt",
      lowPriority: true,
      csv: (entry) => entry.changedAt,
    },
  },
];

function LabelsTable() {
  const screen = useListScreen<EslLabelDto>({
    screen: "inventory.shelf-labels",
    path: "/esl/labels",
    queryKey: (query) => [...shelfKeys.esl, "labels", query],
    sort: "-changedAt",
    filters: { status: "" },
  });
  const { state, update } = screen;
  return (
    <DataTable
      {...screen.tableProps}
      columns={columns}
      getRowId={(entry) => entry.variantId}
      caption="Shelf labels"
      exportName="shelf-labels"
      toolbar={
        <FilterBar
          search={{
            value: state.q,
            onChange: (q) => update({ q }),
            placeholder: "Search SKU, name or barcode",
          }}
          filters={[
            {
              key: "status",
              label: "Status",
              value: state.filters.status ?? "",
              options: [
                { value: "", label: "Any status" },
                ...ESL_LABEL_STATUSES.map((status) => ({
                  value: status,
                  label: ESL_LABEL_STATUS_LABELS[status],
                })),
              ],
              onChange: (status) => update({ status }),
            },
          ]}
          activeCount={screen.activeCount}
          onClear={screen.clearFilters}
          extra={screen.savedViews}
        />
      }
      renderCard={(entry) => (
        <div className="flex flex-col gap-1">
          <div className="flex items-start justify-between gap-2">
            <span className="font-mono text-sm">{entry.label.sku}</span>
            <LabelState entry={entry} />
          </div>
          <LabelItem entry={entry} />
          <LabelPrice entry={entry} />
        </div>
      )}
      empty={
        <EmptyState
          icon={Tags}
          title={screen.filtered ? "No labels match" : "No labels yet"}
          description={
            screen.filtered
              ? "Try another status or clear the filters."
              : "Refresh the labels to build one for every item the branch sells."
          }
        />
      }
    />
  );
}

export function ShelfLabels() {
  const { activeBranch, can } = useSession();
  const branchId = activeBranch?.id ?? null;
  const summary = useEslSummary(branchId);
  const refresh = useEslRefresh();
  const [exporting, setExporting] = useState(false);
  const header = (actions: HeaderAction[] = [], primary: ReactNode = null) => (
    <PageHeader
      title="Shelf labels"
      description="What every electronic shelf label shows — the price the till charges — and whether the label got it."
      primaryAction={primary}
      actions={actions}
    />
  );
  if (summary.isPending)
    return (
      <>
        {header()}
        <PageSkeleton rows={5} />
      </>
    );
  if (summary.isError)
    return (
      <>
        {header()}
        <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />
      </>
    );
  const data = summary.data;
  if (!data.enabled)
    return (
      <>
        {header()}
        <EmptyState
          as="h2"
          icon={Tags}
          title={`Shelf labels are off at ${activeBranch?.name ?? "this branch"}`}
          description="Turn on “Electronic shelf labels” for the branch in the operating rules; the label feed then follows every price, promotion and shelf change."
          action={
            can("settings.view") ? (
              <Button asChild variant="outline">
                <Link href={RULES_DISPLAY}>Open the operating rules</Link>
              </Button>
            ) : undefined
          }
        />
      </>
    );

  const runRefresh = () => {
    if (!branchId) return;
    refresh.mutate(branchId, {
      onSuccess: (result) => toast.success(refreshText(result)),
      onError: (error) => toast.error(errorMessage(error)),
    });
  };
  const exportAs = async (format: "csv" | "json") => {
    if (exporting) return;
    setExporting(true);
    const date = businessDateOf(new Date());
    const code = activeBranch?.code ?? "branch";
    try {
      if (format === "csv") {
        const file = await api.download("/esl/export", `shelf-labels-${code}-${date}.csv`, {
          query: { format: "csv", ...(branchId ? { branchId } : {}) },
        });
        saveBlob(file.fileName, file.blob);
      } else {
        const content = await api.get<unknown>("/esl/export", {
          query: { format: "json", ...(branchId ? { branchId } : {}) },
        });
        saveBlob(
          jsonExportName(code, date),
          new Blob([JSON.stringify(content, null, 2)], { type: "application/json" }),
        );
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setExporting(false);
    }
  };
  const actions: HeaderAction[] = [
    {
      label: "Label file (CSV)",
      icon: FileSpreadsheet,
      onSelect: () => void exportAs("csv"),
      disabled: exporting,
    },
    {
      label: "Label file (JSON)",
      icon: FileJson,
      onSelect: () => void exportAs("json"),
      disabled: exporting,
    },
  ];
  const primary = (
    <Button onClick={runRefresh} disabled={refresh.isPending}>
      <RefreshCw aria-hidden className={refresh.isPending ? "animate-spin" : undefined} />
      Refresh labels
    </Button>
  );
  return (
    <>
      {header(actions, primary)}
      <div className="flex flex-col gap-4">
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {ESL_LABEL_STATUSES.map((status) => (
            <div key={status} className="flex flex-col gap-1 rounded-lg border bg-card p-4">
              <dt className="text-sm text-muted-foreground">{ESL_LABEL_STATUS_LABELS[status]}</dt>
              <dd className="text-2xl font-semibold tabular-nums">{data.counts[status]}</dd>
            </div>
          ))}
        </dl>
        <p className="text-sm text-muted-foreground">
          {data.oldestPendingAt
            ? `Oldest waiting change: ${formatRelative(data.oldestPendingAt)}. `
            : "Nothing is waiting for a label. "}
          {data.lastRefreshAt
            ? `Last full refresh ${formatDateTime(data.lastRefreshAt)}.`
            : "Never refreshed in full."}
        </p>
        <LabelsTable />
      </div>
    </>
  );
}
