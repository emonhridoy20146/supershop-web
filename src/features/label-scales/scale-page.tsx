"use client";

import {
  LABEL_SCALE_BLOCK_LABELS,
  formatTakaPlain,
  LABEL_SCALE_VENDOR_LABELS,
  paisa,
  type LabelScaleDto,
  type LabelScaleFeedDto,
  type LabelScaleLoadDto,
  type LabelScalePluDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { History, Pencil, Scale, Send } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useSession } from "@/features/auth/session";
import { useAllCategories } from "@/features/catalog/api";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { ApiError } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { scaleKeys, useLabelScale, useScaleMutation, useScalePlus } from "./api";
import {
  BLOCK_FIXES,
  capacityText,
  checksumText,
  LABEL_SCALES,
  loadText,
  MANUAL_BRIDGE,
  pluCountText,
  pluPage,
  priceUnitText,
  refusalOf,
  tareText,
  expiryText,
  verificationText,
  whereText,
  type ScaleRefusal,
} from "./model";
import { ScaleStateBadge } from "./state-badge";

// Changing the scale and sending to it bring their forms; they load when opened (05 §11).
const ScaleDialog = dynamic(async () => (await import("./scale-form")).ScaleDialog);
const SendToScaleDialog = dynamic(async () => (await import("./send-dialog")).SendToScaleDialog);

const CRUMB = { label: "Label scales", href: LABEL_SCALES };
const PLU_PAGE_SIZE = 25;

/** INT-12 (D-217): one label scale, the list it should hold, and every load reported for it. */
export function LabelScalePage({ id }: { id: string }) {
  const query = useLabelScale(id);
  if (!query.data)
    return (
      <>
        <PageHeader title="Label scale" breadcrumbs={[CRUMB]} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <ScaleDocument scale={query.data} />;
}

type Pending = "change" | "send" | "off" | "on" | null;

const makeText = (scale: LabelScaleDto) =>
  [LABEL_SCALE_VENDOR_LABELS[scale.vendor], scale.model].filter(Boolean).join(" ");

/** The refusal a blocked scale's list came back with, if that is why it failed. */
function refusalFrom(error: unknown): ScaleRefusal | null {
  return error instanceof ApiError && error.rule === "LABEL_SCALE_BLOCKED"
    ? refusalOf(error.details)
    : null;
}

function ScaleDocument({ scale }: { scale: LabelScaleDto }) {
  const { can } = useSession();
  const manage = can("label_scale.manage");
  const feed = useScalePlus(scale.id, scale.isActive);
  const mutation = useScaleMutation<LabelScaleDto>();
  const [pending, setPending] = useState<Pending>(null);
  const turn = (isActive: boolean) =>
    mutation.mutate(
      {
        method: "patch",
        path: `/label-scales/${scale.id}`,
        body: { isActive, ifUnmodifiedSince: scale.updatedAt },
      },
      {
        onSuccess: () => {
          setPending(null);
          toast.success(isActive ? `${scale.code} is in use` : `${scale.code} is switched off`);
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  const send = feed.data ? (
    <Button onClick={() => setPending("send")}>
      <Send aria-hidden />
      Send to scale
    </Button>
  ) : undefined;
  const editActions = manage
    ? [
        { label: "Change", icon: Pencil, onSelect: () => setPending("change") },
        scale.isActive
          ? { label: "Switch off", destructive: true, onSelect: () => setPending("off") }
          : { label: "Switch on", onSelect: () => setPending("on") },
      ]
    : [];
  return (
    <>
      <DocumentPage
        title={`${scale.code} · ${scale.name}`}
        breadcrumbs={[CRUMB, { label: scale.code }]}
        status={<ScaleStateBadge scale={scale} />}
        facts={[
          { label: "Make", value: makeText(scale) },
          { label: "Where", value: whereText(scale) },
          {
            label: "PLU list",
            value: scale.current
              ? capacityText(scale.current.pluCount, scale.pluCapacity)
              : "Not worked out yet",
          },
          { label: "Last load", value: loadText(scale.lastLoad) },
        ]}
        primaryAction={send}
        actions={editActions}
        tabs={[
          {
            value: "details",
            label: "Details",
            content: (
              <div className="flex flex-col gap-4">
                <ScaleAlerts scale={scale} />
                <ScaleDetails scale={scale} />
              </div>
            ),
          },
          {
            value: "plus",
            label: "PLU list",
            content: <PluList scale={scale} />,
          },
          { value: "loads", label: "Loads", content: <LoadHistory scale={scale} /> },
        ]}
        timeline={{ entityType: "label_scale", entityId: scale.id }}
      />
      {pending === "change" ? <ScaleDialog scale={scale} onClose={() => setPending(null)} /> : null}
      {pending === "send" && feed.data ? (
        <SendToScaleDialog scale={scale} feed={feed.data} onClose={() => setPending(null)} />
      ) : null}
      <ConfirmDialog
        open={pending === "off"}
        onOpenChange={(open) => setPending(open ? "off" : null)}
        title={`Switch off ${scale.code}?`}
        description="It gets no more PLU lists and is left out of the stale-scale checks. Its loads and history stay."
        confirmLabel="Switch off"
        destructive
        pending={mutation.isPending}
        onConfirm={() => turn(false)}
      />
      <ConfirmDialog
        open={pending === "on"}
        onOpenChange={(open) => setPending(open ? "on" : null)}
        title={`Switch on ${scale.code}?`}
        description="It gets today's PLU list again and counts in the stale-scale checks."
        confirmLabel="Switch on"
        pending={mutation.isPending}
        onConfirm={() => turn(true)}
      />
    </>
  );
}

/** What stands between the scale and today's prices, and how to put it right. */
function ScaleAlerts({ scale }: { scale: LabelScaleDto }) {
  const { can } = useSession();
  if (!scale.isActive)
    return (
      <Alert tone="info" title="Switched off">
        It gets no PLU list until it is switched on again.
      </Alert>
    );
  if (scale.blocks.length > 0)
    return (
      <Alert tone="destructive" title="It may not get PLUs">
        <ul className="flex list-disc flex-col gap-1 pl-4">
          {scale.blocks.map((block) => (
            <li key={block}>
              {LABEL_SCALE_BLOCK_LABELS[block]}. {BLOCK_FIXES[block]}
            </li>
          ))}
        </ul>
        {can("compliance.view") && scale.blocks.some((block) => block !== "over_capacity") ? (
          <Link href="/compliance/scales" className="mt-2 inline-block font-medium underline">
            Open the weighing scale register
          </Link>
        ) : null}
      </Alert>
    );
  if (scale.state === "failed")
    return (
      <Alert tone="destructive" title="Its last load failed">
        {scale.lastLoad?.error ?? "No reason given"}. It prints the prices of its last good load
        until a load succeeds.
      </Alert>
    );
  if (scale.state === "out_of_date")
    return (
      <Alert tone="warning" title="Out of date">
        Prices or PLUs changed since its last load: it prints old prices until it loads today&apos;s
        list.
      </Alert>
    );
  if (scale.state === "never_loaded")
    return (
      <Alert tone="info" title="Never loaded">
        Send it today&apos;s list so its labels carry the till&apos;s prices.
      </Alert>
    );
  return null;
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

function ScaleDetails({ scale }: { scale: LabelScaleDto }) {
  const categories = useAllCategories("all");
  const names = new Map((categories.data ?? []).map((category) => [category.id, category.name]));
  const categoryText =
    scale.categoryIds.length === 0
      ? "Every SKU with a scale code"
      : scale.categoryIds.map((id) => names.get(id) ?? "A removed category").join(", ");
  return (
    <Card>
      <CardHeader>
        <CardTitle>Setup</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Detail label="Make">{makeText(scale)}</Detail>
          <Detail label="Where">{whereText(scale)}</Detail>
          <Detail label="PLUs it holds">{pluCountText(scale.pluCapacity)}</Detail>
          <Detail label="Legal verification">{verificationText(scale.verification)}</Detail>
          <Detail label="Categories">{categories.isPending ? "Loading…" : categoryText}</Detail>
          <Detail label="Current list">
            {scale.current ? (
              <>
                {pluCountText(scale.current.pluCount)}, list{" "}
                <span className="font-mono">{checksumText(scale.current.checksum)}</span>, since{" "}
                {formatDateTime(scale.current.since)}
              </>
            ) : (
              "Not worked out yet"
            )}
          </Detail>
          <Detail label="Prints now">
            {scale.lastGoodLoad ? loadText(scale.lastGoodLoad) : "Nothing loaded yet"}
          </Detail>
          <Detail label="Note">{scale.note ?? "None"}</Detail>
        </dl>
      </CardContent>
    </Card>
  );
}

// The PLU list -----------------------------------------------------------------------------------

const pluColumns: ColumnDef<LabelScalePluDto>[] = [
  {
    id: "plu",
    header: "PLU",
    cell: ({ row }) => <span className="font-mono">{row.original.plu}</span>,
    meta: { label: "PLU", sortField: "plu", csv: (plu) => plu.plu },
  },
  {
    id: "labelName",
    header: "Label name",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span className="font-medium">{row.original.labelName}</span>
        <span className="text-sm text-muted-foreground">
          {row.original.sku} · {row.original.name}
        </span>
      </span>
    ),
    meta: { label: "Label name", sortField: "labelName", csv: (plu) => plu.labelName },
  },
  {
    id: "unitPricePaisa",
    header: "Price",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">
        <Money value={paisa(row.original.unitPricePaisa)} /> {priceUnitText(row.original)}
      </span>
    ),
    meta: {
      label: "Price",
      align: "right",
      sortField: "unitPricePaisa",
      csv: (plu) => `${formatTakaPlain(paisa(plu.unitPricePaisa))} ${priceUnitText(plu)}`,
    },
  },
  {
    id: "tare",
    header: "Tare",
    cell: ({ row }) => tareText(row.original.tareMilli),
    meta: { label: "Tare", lowPriority: true, csv: (plu) => tareText(plu.tareMilli) },
  },
  {
    id: "useBy",
    header: "Use by",
    cell: ({ row }) => expiryText(row.original.useByDays),
    meta: { label: "Use by", lowPriority: true, csv: (plu) => expiryText(plu.useByDays) },
  },
];

/** Its own subscription: a query result only re-renders the component that read the field. */
function PluList({ scale }: { scale: LabelScaleDto }) {
  const feed = useScalePlus(scale.id, scale.isActive);
  const [view, setView] = useState({ q: "", sort: "plu", page: 1, pageSize: PLU_PAGE_SIZE });
  if (!scale.isActive)
    return (
      <EmptyState
        icon={Scale}
        title="Switched off"
        description="A switched-off scale gets no PLU list."
      />
    );
  const refusal = refusalFrom(feed.error);
  if (refusal) return <RefusedList refusal={refusal} />;
  const shown = feed.data ? pluPage(feed.data.plus, view) : null;
  return (
    <div className="flex flex-col gap-3">
      {feed.data ? <FeedSummary feed={feed.data} /> : null}
      <DataTable
        screen="inventory.label-scale-plus"
        columns={pluColumns}
        rows={shown?.rows}
        total={shown?.total}
        loading={feed.isPending}
        error={feed.error}
        onRetry={() => void feed.refetch()}
        page={view.page}
        pageSize={view.pageSize}
        sort={view.sort}
        onPageChange={(page) => setView((current) => ({ ...current, page }))}
        onPageSizeChange={(pageSize) => setView((current) => ({ ...current, pageSize, page: 1 }))}
        onSortChange={(sort) => setView((current) => ({ ...current, sort, page: 1 }))}
        getRowId={(plu) => plu.variantId}
        caption={`PLUs for ${scale.code}`}
        exportName={`scale-${scale.code}-plus`}
        exportRows={async () => feed.data?.plus ?? []}
        toolbar={
          <FilterBar
            search={{
              value: view.q,
              onChange: (q) => setView((current) => ({ ...current, q, page: 1 })),
              placeholder: "Search PLU, SKU or name",
            }}
            filters={[]}
            activeCount={0}
            onClear={() => setView((current) => ({ ...current, q: "", page: 1 }))}
          />
        }
        renderCard={(plu) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">
                <span className="font-mono">{plu.plu}</span> · {plu.labelName}
              </span>
              <span className="whitespace-nowrap">
                <Money value={paisa(plu.unitPricePaisa)} /> {priceUnitText(plu)}
              </span>
            </div>
            <span className="text-sm text-muted-foreground">
              {plu.sku} · Tare: {tareText(plu.tareMilli)} · Use by: {expiryText(plu.useByDays)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Scale}
            title={view.q ? "No PLUs match" : "No PLUs for this scale"}
            description={
              view.q
                ? "Try another PLU, SKU or name."
                : "Give SKUs a scale code on their product page, or widen the scale's categories."
            }
          />
        }
      />
    </div>
  );
}

function FeedSummary({ feed }: { feed: LabelScaleFeedDto }) {
  return (
    <p className="text-sm text-muted-foreground">
      {pluCountText(feed.pluCount)} at the till&apos;s regular price (VAT included, before
      promotions), list <span className="font-mono">{checksumText(feed.checksum)}</span>. Barcodes
      start with {feed.barcodeFormat.prefix}.
    </p>
  );
}

function RefusedList({ refusal }: { refusal: ScaleRefusal }) {
  return (
    <Alert tone="destructive" title="The PLU list is held back">
      <ul className="flex list-disc flex-col gap-1 pl-4">
        {refusal.blocks.map((block) => (
          <li key={block}>
            {LABEL_SCALE_BLOCK_LABELS[block]}
            {block === "over_capacity" && refusal.pluCount !== null && refusal.pluCapacity !== null
              ? `: ${capacityText(refusal.pluCount, refusal.pluCapacity)}`
              : ""}
            . {BLOCK_FIXES[block]}
          </li>
        ))}
      </ul>
    </Alert>
  );
}

// Loads ------------------------------------------------------------------------------------------

const reporterText = (load: LabelScaleLoadDto) =>
  [load.reportedBy?.name, load.bridge ?? MANUAL_BRIDGE].filter(Boolean).join(" · ");

const loadColumns: ColumnDef<LabelScaleLoadDto>[] = [
  {
    id: "reportedAt",
    header: "When",
    cell: ({ row }) => formatDateTime(row.original.reportedAt),
    meta: { label: "When", sortField: "reportedAt", csv: (load) => load.reportedAt },
  },
  {
    id: "status",
    header: "Result",
    cell: ({ row }) => <LoadBadge load={row.original} />,
    meta: { label: "Result", csv: (load) => load.status },
  },
  {
    id: "pluCount",
    header: "PLUs",
    cell: ({ row }) => pluCountText(row.original.pluCount),
    meta: { label: "PLUs", align: "right", csv: (load) => load.pluCount },
  },
  {
    id: "list",
    header: "List",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span className="font-mono text-sm">{checksumText(row.original.checksum)}</span>
        <span className="text-sm text-muted-foreground">
          {row.original.wasCurrent ? "Today's list then" : "An older list"}
        </span>
      </span>
    ),
    meta: { label: "List", lowPriority: true, csv: (load) => load.checksum },
  },
  {
    id: "error",
    header: "What went wrong",
    cell: ({ row }) => <span className="text-sm">{row.original.error ?? "—"}</span>,
    meta: { label: "What went wrong", csv: (load) => load.error },
  },
  {
    id: "by",
    header: "Reported by",
    cell: ({ row }) => <span className="text-sm">{reporterText(row.original)}</span>,
    meta: { label: "Reported by", lowPriority: true, csv: reporterText },
  },
];

function LoadBadge({ load }: { load: LabelScaleLoadDto }) {
  return load.status === "loaded" ? (
    <Badge tone="success">Loaded</Badge>
  ) : (
    <Badge tone="destructive">Failed</Badge>
  );
}

function LoadHistory({ scale }: { scale: LabelScaleDto }) {
  const screen = useListScreen<LabelScaleLoadDto>({
    screen: "inventory.label-scale-loads",
    path: `/label-scales/${scale.id}/loads`,
    queryKey: (query) => [...scaleKeys.loads(scale.id), query],
    sort: "-reportedAt",
    filters: { status: "" },
  });
  const { state, update } = screen;
  return (
    <DataTable
      {...screen.tableProps}
      columns={loadColumns}
      getRowId={(load) => load.id}
      caption={`Loads reported for ${scale.code}`}
      exportName={`scale-${scale.code}-loads`}
      toolbar={
        <FilterBar
          filters={[
            {
              key: "status",
              label: "Result",
              value: state.filters.status ?? "",
              options: [
                { value: "", label: "Any result" },
                { value: "loaded", label: "Loaded" },
                { value: "failed", label: "Failed" },
              ],
              onChange: (status) => update({ status }),
            },
          ]}
          activeCount={screen.activeCount}
          onClear={screen.clearFilters}
        />
      }
      renderCard={(load) => (
        <div className="flex flex-col gap-1">
          <div className="flex items-start justify-between gap-2">
            <span className="font-medium">{formatDateTime(load.reportedAt)}</span>
            <LoadBadge load={load} />
          </div>
          <span className="text-sm text-muted-foreground">
            {pluCountText(load.pluCount)} · {reporterText(load)}
          </span>
          {load.error ? <span className="text-sm">{load.error}</span> : null}
        </div>
      )}
      empty={
        <EmptyState
          icon={History}
          title={screen.filtered ? "No loads match" : "No loads yet"}
          description={
            screen.filtered
              ? "Try another result, or clear the filter."
              : "Each time the bridge or someone at the scale loads a list, it shows here."
          }
        />
      }
    />
  );
}
