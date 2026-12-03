"use client";

import {
  COMPLIANCE_REQUEST_STATUSES,
  type ComplianceProfileDto,
  type ComplianceRequestDto,
  type SupplierDocumentDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { CheckCircle2, ShieldCheck, XCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { DocumentRow } from "@/features/procurement/collaboration";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { ChangesTable, ComplianceItems, RequestStatusBadge } from "./components";
import { CHANGE_LABELS, REQUEST_STATUS, type ChangeKey } from "./model";

const keys = {
  all: ["supplier-compliance"] as const,
  profile: (supplierId: string) => ["supplier-compliance", "profile", supplierId] as const,
  list: (query: object) => ["supplier-compliance", "requests", query] as const,
  one: (id: string) => ["supplier-compliance", "request", id] as const,
};
const requestRoute = (id: string) => `/purchasing/compliance-updates/${id}`;
const changedItems = (request: ComplianceRequestDto) =>
  Object.keys(request.changes)
    .map((key) => CHANGE_LABELS[key as ChangeKey])
    .join(", ");

/** SUP-14 on the supplier page: what is on record and its state, and any update waiting. */
export function SupplierComplianceTab({ supplierId }: { supplierId: string }) {
  const profile = useQuery({
    queryKey: keys.profile(supplierId),
    queryFn: () => api.get<ComplianceProfileDto>(`/suppliers/${supplierId}/compliance`),
  });
  if (profile.isPending) return <PageSkeleton rows={2} />;
  if (profile.isError)
    return <ErrorState error={profile.error} onRetry={() => void profile.refetch()} />;
  return (
    <div className="flex flex-col gap-4">
      {profile.data.pendingRequestId ? (
        <Alert tone="info" title="The supplier asked to update these details">
          <Link href={requestRoute(profile.data.pendingRequestId)} className="underline">
            Check the update
          </Link>{" "}
          against the certificates they attached.
        </Alert>
      ) : null}
      <ComplianceItems items={profile.data.items} />
      <p className="text-sm text-muted-foreground">
        Edit these on the Details tab, or approve an update the supplier sends from the portal.{" "}
        <Link
          href={`/purchasing/compliance-updates?supplierId=${supplierId}&status=`}
          className="underline"
        >
          Past updates
        </Link>
      </p>
    </div>
  );
}

const columns: ColumnDef<ComplianceRequestDto>[] = [
  {
    id: "supplier",
    header: "Supplier",
    cell: ({ row }) => (
      <Link href={requestRoute(row.original.id)} className="flex min-w-32 flex-col hover:underline">
        <span className="font-medium">{row.original.supplier.name}</span>
        <span className="font-mono text-xs text-muted-foreground">
          {row.original.supplier.code}
        </span>
      </Link>
    ),
    meta: { label: "Supplier", csv: (row) => row.supplier.name },
  },
  {
    id: "changes",
    header: "Changes",
    cell: ({ row }) => changedItems(row.original),
    meta: { label: "Changes", csv: changedItems },
  },
  {
    id: "createdAt",
    header: "Sent",
    cell: ({ row }) => formatDateTime(row.original.createdAt),
    meta: { label: "Sent", sortField: "createdAt", csv: (row) => row.createdAt },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <RequestStatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (row) => REQUEST_STATUS[row.status].label },
  },
];

/** SUP-14: suppliers' updates to their registrations and licences, to verify. */
export function ComplianceRequestsList() {
  const router = useRouter();
  const screen = useListScreen<ComplianceRequestDto>({
    screen: "purchasing.compliance-updates",
    path: "/supplier-compliance-requests",
    queryKey: (query) => keys.list(query),
    sort: "-createdAt",
    filters: { status: "submitted", supplierId: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Compliance updates"
        description="Suppliers ask through the portal to update their BIN, TIN, trade licence, BFSA, BSTI or PSR. Check each against the attached certificate before it changes the record."
      />
      {state.filters.supplierId ? (
        <Alert tone="info" title="One supplier only">
          <button type="button" className="underline" onClick={() => update({ supplierId: "" })}>
            Show every supplier
          </button>
        </Alert>
      ) : null}
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(requestRoute(row.id))}
        caption="Compliance updates"
        exportName="compliance-updates"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...COMPLIANCE_REQUEST_STATUSES.map((status) => ({
                    value: status,
                    label: REQUEST_STATUS[status].label,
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
        renderCard={(row) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{row.supplier.name}</span>
              <RequestStatusBadge status={row.status} />
            </div>
            <span className="text-sm">{changedItems(row)}</span>
            <span className="text-sm text-muted-foreground">{formatDateTime(row.createdAt)}</span>
          </div>
        )}
        empty={
          <EmptyState
            icon={ShieldCheck}
            title={screen.filtered ? "No updates match" : "No compliance updates"}
            description={
              screen.filtered
                ? "Try another status or clear the filter."
                : "Updates suppliers send from the portal appear here."
            }
          />
        }
      />
    </>
  );
}

/** One update: the changes next to the record, the certificates attached; approve or reject. */
export function ComplianceRequestPage({ id }: { id: string }) {
  const { can } = useSession();
  const queryClient = useQueryClient();
  const [deciding, setDeciding] = useState<"approve" | "reject" | null>(null);
  const request = useQuery({
    queryKey: keys.one(id),
    queryFn: () => api.get<ComplianceRequestDto>(`/supplier-compliance-requests/${id}`),
  });
  const supplierId = request.data?.supplier.id;
  const documents = useQuery({
    queryKey: ["procurement", "supplier-documents", supplierId, "all"],
    queryFn: () =>
      api.get<SupplierDocumentDto[]>("/supplier-documents", {
        query: { supplierId, status: "all" },
      }),
    enabled: Boolean(supplierId) && (request.data?.documentIds.length ?? 0) > 0,
  });
  const decide = useMutation({
    mutationFn: (body: { decision: "approve" | "reject"; note: string | null }) =>
      api.post<ComplianceRequestDto>(`/supplier-compliance-requests/${id}/decide`, body),
    onSuccess: () =>
      Promise.all(
        [keys.all, ["suppliers"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      ),
  });
  const crumbs = [{ label: "Compliance updates", href: "/purchasing/compliance-updates" }];
  if (request.isPending || request.isError)
    return (
      <>
        <PageHeader title="Compliance update" breadcrumbs={crumbs} />
        {request.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={request.error} onRetry={() => void request.refetch()} />
        )}
      </>
    );
  const data = request.data;
  const open = data.status === "submitted" && can("supplier.manage");
  const attached = (documents.data ?? []).filter((document) =>
    data.documentIds.includes(document.id),
  );
  return (
    <>
      <DocumentPage
        title={`Update from ${data.supplier.name}`}
        breadcrumbs={[...crumbs, { label: data.supplier.code }]}
        status={<RequestStatusBadge status={data.status} />}
        facts={[
          {
            label: "Supplier",
            value: (
              <Link href={`/suppliers/${data.supplier.id}`} className="hover:underline">
                {data.supplier.name}
              </Link>
            ),
          },
          { label: "Sent", value: formatDateTime(data.createdAt) },
          { label: "Certificates", value: String(data.documentIds.length) },
        ]}
        primaryAction={
          open ? (
            <Button onClick={() => setDeciding("approve")}>
              <CheckCircle2 aria-hidden />
              Approve
            </Button>
          ) : undefined
        }
        actions={
          open
            ? [
                {
                  label: "Reject",
                  icon: XCircle,
                  destructive: true,
                  onSelect: () => setDeciding("reject"),
                },
              ]
            : []
        }
        tabs={[
          {
            value: "changes",
            label: "Changes",
            content: (
              <div className="flex max-w-3xl flex-col gap-4">
                <ChangesTable request={data} />
                {data.note ? (
                  <p className="text-sm">
                    <span className="text-muted-foreground">Supplier&apos;s note:</span> {data.note}
                  </p>
                ) : null}
                <section className="flex flex-col gap-2" aria-labelledby="attached-title">
                  <h2 id="attached-title" className="font-semibold">
                    Attached certificates
                  </h2>
                  {data.documentIds.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      None attached. Ask the supplier for the certificate before approving.
                    </p>
                  ) : documents.isPending ? (
                    <PageSkeleton rows={1} />
                  ) : documents.isError ? (
                    <ErrorState error={documents.error} onRetry={() => void documents.refetch()} />
                  ) : (
                    <ul
                      className="flex flex-col divide-y rounded-md border"
                      aria-label="Attached certificates"
                    >
                      {attached.map((document) => (
                        <DocumentRow key={document.id} document={document} />
                      ))}
                    </ul>
                  )}
                </section>
                {data.decidedAt ? (
                  <p className="text-sm text-muted-foreground">
                    {REQUEST_STATUS[data.status].label} {formatDateTime(data.decidedAt)}
                    {data.decidedBy ? ` by ${data.decidedBy.name}` : ""}
                    {data.decisionNote ? `: ${data.decisionNote}` : ""}
                  </p>
                ) : null}
                {data.status === "approved" ? (
                  <p className="text-sm text-muted-foreground">
                    The supplier&apos;s record now holds these values (checked{" "}
                    {formatDate((data.decidedAt ?? data.createdAt).slice(0, 10))}).
                  </p>
                ) : null}
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "supplier_compliance_request", entityId: data.id }}
      />
      <ConfirmDialog
        open={deciding === "approve"}
        onOpenChange={(value) => (value ? undefined : setDeciding(null))}
        title="Approve this update?"
        description={`${data.supplier.name}'s record takes the new values at once, and the reminders follow the new expiry dates.`}
        confirmLabel="Approve"
        pending={decide.isPending}
        onConfirm={() =>
          decide.mutate(
            { decision: "approve", note: null },
            {
              onSuccess: () => {
                toast.success("Update approved");
                setDeciding(null);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
      <ConfirmDialog
        open={deciding === "reject"}
        onOpenChange={(value) => (value ? undefined : setDeciding(null))}
        title="Reject this update?"
        description="The record stays as it is. Say why; the supplier sees it in the portal."
        confirmLabel="Reject"
        destructive
        requireReason
        pending={decide.isPending}
        onConfirm={(note) =>
          decide.mutate(
            { decision: "reject", note },
            {
              onSuccess: () => {
                toast.success("Update rejected");
                setDeciding(null);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
    </>
  );
}
