"use client";

import { Ban, RotateCcw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DocumentPage } from "@/components/document-page";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { useSession } from "@/features/auth/session";
import { useBranch, useBranchAction } from "./api";
import { BranchForm } from "./branch-form";
import { BranchTerminalsTab, NumberSeriesTab } from "./branch-tabs";
import { ClosingRuleBadge } from "./branches-list";
import { errorMessage } from "./common";
import { LegalHoldBadge } from "@/features/legal-holds/held-badge";
import { useLegalHoldActions } from "@/features/legal-holds/hold-link";

const crumbs = [
  { label: "Settings", href: "/settings" },
  { label: "Branches", href: "/settings/branches" },
];

/** One branch: its details and history; deactivate or reactivate it. */
export function BranchPage({ id }: { id: string }) {
  const holdActions = useLegalHoldActions();
  const branch = useBranch(id);
  const action = useBranchAction();
  const { can } = useSession();
  const [confirming, setConfirming] = useState(false);
  const canManage = can("branch.manage");

  if (branch.isPending || branch.isError) {
    return (
      <>
        <PageHeader title="Branch" breadcrumbs={crumbs} />
        {branch.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={branch.error} onRetry={() => void branch.refetch()} />
        )}
      </>
    );
  }
  const data = branch.data;
  const deactivating = data.isActive;
  return (
    <>
      <DocumentPage
        title={`${data.code} · ${data.name}`}
        breadcrumbs={[...crumbs, { label: data.code }]}
        status={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status={data.isActive ? "active" : "inactive"} />
            <ClosingRuleBadge branch={data} />
            <LegalHoldBadge subjectType="branch" subjectId={data.id} />
          </span>
        }
        facts={[
          { label: "Terminals", value: data.terminalCount },
          { label: "Region", value: data.region?.name ?? "None" },
          ...(data.legalEntity
            ? [
                {
                  label: "Legal entity",
                  value: `${data.legalEntity.code} · ${data.legalEntity.name}`,
                },
              ]
            : []),
        ]}
        actions={[
          ...(canManage
            ? [
                deactivating
                  ? {
                      label: "Deactivate branch",
                      icon: Ban,
                      destructive: true,
                      onSelect: () => setConfirming(true),
                    }
                  : {
                      label: "Reactivate branch",
                      icon: RotateCcw,
                      onSelect: () => setConfirming(true),
                    },
              ]
            : []),
          ...holdActions({
            subjectType: "branch",
            documentType: null,
            subject: { id: data.id, label: `${data.code} · ${data.name}` },
          }),
        ]}
        tabs={[
          {
            value: "details",
            label: "Details",
            content: <BranchForm key={data.updatedAt} branch={data} canEdit={canManage} />,
          },
          {
            value: "terminals",
            label: "Terminals",
            content: <BranchTerminalsTab branchId={data.id} branchActive={data.isActive} />,
          },
          {
            value: "number-series",
            label: "Number series",
            content: <NumberSeriesTab branchId={data.id} />,
          },
        ]}
        timeline={{ entityType: "branch", entityId: data.id }}
      />
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={deactivating ? `Deactivate ${data.code}?` : `Reactivate ${data.code}?`}
        description={
          deactivating
            ? "Nobody can sell or receive stock in this branch until it is reactivated. Its history stays."
            : "The branch can trade again and appears in branch pickers."
        }
        confirmLabel={deactivating ? "Deactivate" : "Reactivate"}
        destructive={deactivating}
        requireReason={deactivating}
        pending={action.isPending}
        onConfirm={(reason) =>
          action.mutate(
            { id: data.id, action: deactivating ? "deactivate" : "activate", reason },
            {
              onSuccess: () => {
                toast.success(deactivating ? "Branch deactivated" : "Branch reactivated");
                setConfirming(false);
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          )
        }
      />
    </>
  );
}
