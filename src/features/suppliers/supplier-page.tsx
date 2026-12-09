"use client";

import { paisa } from "@supershop/shared";
import { Ban, RotateCcw, Scale } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DocumentPage } from "@/components/document-page";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { SupplierEdiTab } from "@/features/edi/connections";
import { useSession } from "@/features/auth/session";
import { SupplierDocumentsTab } from "@/features/procurement/collaboration";
import { SupplierTermsTab } from "@/features/procurement/terms";
import { SupplierComplianceTab } from "@/features/supplier-compliance/staff";
import { errorMessage } from "@/features/settings/common";
import { useSupplier, useSupplierMutation } from "./api";
import { SupplierAccountsTab } from "./supplier-accounts";
import { SupplierForm } from "./supplier-form";
import { SupplierPortalTab } from "./supplier-portal-users";
import { SupplierProductsTab } from "./supplier-products";
import { SupplierStatementTab } from "./supplier-statement";
import { termsLabel } from "./suppliers-list";
import { LegalHoldBadge } from "@/features/legal-holds/held-badge";
import { useLegalHoldActions } from "@/features/legal-holds/hold-link";

const crumbs = [{ label: "Suppliers", href: "/suppliers" }];

/**
 * PUR-01, PUR-02, PAY-10, SRM-03: one supplier — details, payout accounts, products, trade terms
 * and statement.
 */
export function SupplierPage({ id }: { id: string }) {
  const holdActions = useLegalHoldActions();
  const supplier = useSupplier(id);
  const mutation = useSupplierMutation();
  const { can } = useSession();
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const canManage = can("supplier.manage");

  if (supplier.isPending || supplier.isError) {
    return (
      <>
        <PageHeader title="Supplier" breadcrumbs={crumbs} />
        {supplier.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={supplier.error} onRetry={() => void supplier.refetch()} />
        )}
      </>
    );
  }
  const data = supplier.data;
  const deactivating = data.isActive;

  return (
    <>
      <DocumentPage
        title={data.name}
        breadcrumbs={[...crumbs, { label: data.code }]}
        status={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status={data.isActive ? "active" : "inactive"} />
            {data.isConsignment ? <Badge tone="info">Consignment</Badge> : null}
            <LegalHoldBadge subjectType="supplier" subjectId={data.id} />
          </span>
        }
        facts={[
          { label: "Code", value: <span className="font-mono">{data.code}</span> },
          { label: "Terms", value: termsLabel(data.paymentTermsDays) },
          ...(data.balancePaisa === undefined
            ? []
            : [
                {
                  label: "We owe",
                  value: <Money value={paisa(data.balancePaisa)} className="font-medium" />,
                },
              ]),
        ]}
        actions={[
          ...[
            ...(can("supplier_payment.view")
              ? [
                  {
                    label: "Bills and matching",
                    icon: Scale,
                    onSelect: () => router.push(`/purchasing/bills?supplierId=${data.id}`),
                  },
                ]
              : []),
            ...(canManage
              ? [
                  deactivating
                    ? {
                        label: "Deactivate supplier",
                        icon: Ban,
                        destructive: true,
                        onSelect: () => setConfirming(true),
                      }
                    : {
                        label: "Reactivate supplier",
                        icon: RotateCcw,
                        onSelect: () => setConfirming(true),
                      },
                ]
              : []),
          ],
          ...holdActions({
            subjectType: "supplier",
            documentType: null,
            subject: { id: data.id, label: `${data.code} · ${data.name}` },
          }),
        ]}
        tabs={[
          {
            value: "details",
            label: "Details",
            content: <SupplierForm key={data.updatedAt} supplier={data} canEdit={canManage} />,
          },
          {
            value: "accounts",
            label: "Payout accounts",
            content: <SupplierAccountsTab supplier={data} canManage={canManage} />,
          },
          {
            value: "products",
            label: "Products",
            content: <SupplierProductsTab supplierId={data.id} canManage={canManage} />,
          },
          ...(can("supplier_terms.manage") || can("rebate.view")
            ? [
                {
                  value: "terms",
                  label: "Trade terms",
                  content: <SupplierTermsTab supplier={data} />,
                },
              ]
            : []),
          {
            value: "documents",
            label: "Documents",
            content: <SupplierDocumentsTab supplierId={data.id} />,
          },
          {
            value: "compliance",
            label: "Compliance",
            content: <SupplierComplianceTab supplierId={data.id} />,
          },
          {
            value: "statement",
            label: "Statement",
            content: <SupplierStatementTab supplierId={data.id} />,
          },
          ...(can("supplier.portal.manage")
            ? [{ value: "portal", label: "Portal", content: <SupplierPortalTab supplier={data} /> }]
            : []),
          ...(can("supplier.edi.view")
            ? [{ value: "edi", label: "EDI", content: <SupplierEdiTab supplierId={data.id} /> }]
            : []),
        ]}
        timeline={{ entityType: "supplier", entityId: data.id }}
      />
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={deactivating ? `Deactivate ${data.name}?` : `Reactivate ${data.name}?`}
        description={
          deactivating
            ? "No new purchase orders or receipts can be made for this supplier. Its history and balance stay."
            : "The supplier can be chosen on purchase orders and receipts again."
        }
        confirmLabel={deactivating ? "Deactivate supplier" : "Reactivate supplier"}
        destructive={deactivating}
        requireReason={deactivating}
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            { id: data.id, action: deactivating ? "deactivate" : "activate", reason },
            {
              onSuccess: () => {
                toast.success(deactivating ? "Supplier deactivated" : "Supplier reactivated");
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
