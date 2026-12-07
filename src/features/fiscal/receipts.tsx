"use client";

import {
  FISCAL_DOC_TYPES,
  FISCAL_RECEIPT_STATUS_LABELS,
  FISCAL_RECEIPT_STATUSES,
  type FiscalReceiptDto,
  type FiscalReceiptStatus,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { ReceiptText, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader, type HeaderAction } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { useSession } from "@/features/auth/session";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDateTime } from "@/lib/format";
import { fiscalKeys, useFiscalDeviceChoices, useFiscalSummary } from "./api";
import {
  DOC_TYPE_LABELS,
  docHref,
  FISCAL_DEVICES,
  FISCAL_RECEIPTS,
  RECEIPT_STATUS_TONES,
} from "./fiscal-model";

/** VAT-18/19 (D-187): every document sent to a fiscal device, its approval code or its error. */

export function ReceiptStatusBadge({ status }: { status: FiscalReceiptStatus }) {
  return <Badge tone={RECEIPT_STATUS_TONES[status]}>{FISCAL_RECEIPT_STATUS_LABELS[status]}</Badge>;
}

const columns: ColumnDef<FiscalReceiptDto>[] = [
  {
    id: "docNo",
    header: "Document",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <Link
          href={docHref(row.original)}
          className="font-mono underline"
          onClick={(event) => event.stopPropagation()}
        >
          {row.original.docNo}
        </Link>
        <span className="text-xs text-muted-foreground">
          {DOC_TYPE_LABELS[row.original.docType]}
        </span>
      </span>
    ),
    meta: { label: "Document", csv: (receipt) => receipt.docNo },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <ReceiptStatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (receipt) => FISCAL_RECEIPT_STATUS_LABELS[receipt.status] },
  },
  {
    id: "approvalCode",
    header: "Approval code",
    cell: ({ row }) =>
      row.original.approvalCode ? (
        <span className="font-mono break-all">{row.original.approvalCode}</span>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
    meta: { label: "Approval code", csv: (receipt) => receipt.approvalCode ?? "" },
  },
  {
    id: "device",
    header: "Device",
    cell: ({ row }) => row.original.device.name,
    meta: { label: "Device", lowPriority: true, csv: (receipt) => receipt.device.name },
  },
  {
    id: "attempts",
    header: "Tries",
    cell: ({ row }) => row.original.attempts,
    meta: {
      label: "Tries",
      align: "right",
      lowPriority: true,
      csv: (receipt) => String(receipt.attempts),
    },
  },
  {
    id: "createdAt",
    header: "Sent",
    cell: ({ row }) => formatDateTime(row.original.createdAt),
    meta: { label: "Sent", sortField: "createdAt", csv: (receipt) => receipt.createdAt },
  },
  {
    id: "signedAt",
    header: "Signed",
    cell: ({ row }) => (row.original.signedAt ? formatDateTime(row.original.signedAt) : "—"),
    meta: {
      label: "Signed",
      sortField: "signedAt",
      lowPriority: true,
      csv: (receipt) => receipt.signedAt ?? "",
    },
  },
];

function SummaryTiles({
  status,
  onStatus,
}: {
  status: string;
  onStatus: (status: string) => void;
}) {
  const { activeBranch } = useSession();
  const summary = useFiscalSummary(activeBranch?.id ?? null);
  if (!summary.data) return null;
  const { counts, oldestQueuedAt } = summary.data;
  return (
    <ul aria-label="Documents by fiscal status" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {FISCAL_RECEIPT_STATUSES.map((value) => (
        <li key={value}>
          <button
            type="button"
            aria-pressed={status === value}
            onClick={() => onStatus(status === value ? "" : value)}
            className="flex w-full flex-col gap-1 rounded-lg border bg-card p-4 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-pressed:border-primary"
          >
            <span className="text-sm text-muted-foreground">
              {FISCAL_RECEIPT_STATUS_LABELS[value]}
            </span>
            <span className="text-2xl font-semibold tabular-nums">{counts[value]}</span>
            {value === "queued" && oldestQueuedAt ? (
              <span className="text-xs text-muted-foreground">
                Oldest {formatDateTime(oldestQueuedAt)}
              </span>
            ) : null}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function FiscalReceiptsList() {
  const router = useRouter();
  const { can } = useSession();
  const manage = can("fiscal_device.manage");
  const devices = useFiscalDeviceChoices(manage);
  const screen = useListScreen<FiscalReceiptDto>({
    screen: "vat.fiscal-receipts",
    path: "/fiscal/receipts",
    queryKey: (query) => [...fiscalKeys.receipts, "list", query],
    sort: "-createdAt",
    filters: { status: "", docType: "", deviceId: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const actions: HeaderAction[] = manage
    ? [{ label: "Fiscal devices", icon: ShieldCheck, onSelect: () => router.push(FISCAL_DEVICES) }]
    : [];
  return (
    <>
      <PageHeader
        title="Fiscal receipts"
        description="Every sale, return and void sent to a fiscal device: its NBR approval code, or why it is not signed yet."
        actions={actions}
      />
      <div className="flex flex-col gap-4">
        <SummaryTiles
          status={state.filters.status ?? ""}
          onStatus={(status) => update({ status })}
        />
        <DataTable
          {...screen.tableProps}
          columns={columns}
          getRowId={(receipt) => receipt.id}
          onOpen={(receipt) => router.push(`${FISCAL_RECEIPTS}/${receipt.id}`)}
          caption="Fiscal receipts"
          exportName="fiscal-receipts"
          toolbar={
            <FilterBar
              search={{
                value: state.q,
                onChange: (q) => update({ q }),
                placeholder: "Search document no. or approval code",
              }}
              dateRange={{
                from: state.filters.from ?? "",
                to: state.filters.to ?? "",
                onChange: ({ from, to }) => update({ from, to }),
              }}
              filters={[
                {
                  key: "status",
                  label: "Status",
                  value: state.filters.status ?? "",
                  options: [
                    { value: "", label: "Any status" },
                    ...FISCAL_RECEIPT_STATUSES.map((value) => ({
                      value,
                      label: FISCAL_RECEIPT_STATUS_LABELS[value],
                    })),
                  ],
                  onChange: (status) => update({ status }),
                },
                {
                  key: "docType",
                  label: "Document",
                  value: state.filters.docType ?? "",
                  options: [
                    { value: "", label: "Any document" },
                    ...FISCAL_DOC_TYPES.map((value) => ({ value, label: DOC_TYPE_LABELS[value] })),
                  ],
                  onChange: (docType) => update({ docType }),
                },
              ]}
              activeCount={screen.activeCount}
              onClear={screen.clearFilters}
              extra={
                <>
                  {manage ? (
                    <div className="w-full sm:w-56">
                      <SelectControl
                        id="fiscal-device"
                        ariaLabel="Device"
                        value={state.filters.deviceId ?? ""}
                        onChange={(deviceId) => update({ deviceId })}
                        options={(devices.data ?? []).map((device) => ({
                          value: device.id,
                          label: device.name,
                        }))}
                        placeholder="Every device"
                        noneLabel="Every device"
                      />
                    </div>
                  ) : null}
                  {screen.savedViews}
                </>
              }
            />
          }
          renderCard={(receipt) => (
            <div className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="flex flex-col">
                  <span className="font-mono">{receipt.docNo}</span>
                  <span className="text-xs text-muted-foreground">
                    {DOC_TYPE_LABELS[receipt.docType]} · {receipt.device.name}
                  </span>
                </span>
                <ReceiptStatusBadge status={receipt.status} />
              </div>
              {receipt.approvalCode ? (
                <span className="font-mono text-sm break-all">{receipt.approvalCode}</span>
              ) : receipt.lastError ? (
                <span className="text-sm text-destructive-strong">{receipt.lastError}</span>
              ) : null}
              <span className="text-sm text-muted-foreground">
                {formatDateTime(receipt.createdAt)}
              </span>
            </div>
          )}
          empty={
            <EmptyState
              icon={ReceiptText}
              title={screen.filtered ? "No fiscal receipts match" : "No fiscal receipts yet"}
              description={
                screen.filtered
                  ? "Try another status, document or date, or clear the filters."
                  : "Once the branch has a fiscal device, every sale, return and void appears here with its approval code."
              }
            />
          }
        />
      </div>
    </>
  );
}
