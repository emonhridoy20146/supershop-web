"use client";

import { LICENCE_KIND_LABELS, type LicenceDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw, XCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DocumentPage } from "@/components/document-page";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { expiryText, licenceScope } from "./model";
import {
  complianceKeys,
  ExpiryBadge,
  Fact,
  FileLinks,
  licenceRoute,
  useComplianceMutation,
} from "./registers-parts";

/** CMP-01: one licence — its dates, scans and renewal; renew or retire it. */
export function LicencePage({ id }: { id: string }) {
  const router = useRouter();
  const { can } = useSession();
  const [retiring, setRetiring] = useState(false);
  const mutation = useComplianceMutation();
  const item = useQuery({
    queryKey: complianceKeys.one("licences", id),
    queryFn: () => api.get<LicenceDto>(`/compliance/licences/${id}`),
  });
  const crumbs = [{ label: "Licences", href: "/compliance/licences" }];
  if (item.isPending || item.isError)
    return (
      <>
        <PageHeader title="Licence" breadcrumbs={crumbs} />
        {item.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={item.error} onRetry={() => void item.refetch()} />
        )}
      </>
    );
  const data = item.data;
  const manage = can("compliance.manage") && data.isActive;
  return (
    <>
      <DocumentPage
        title={data.title}
        breadcrumbs={[...crumbs, { label: data.number }]}
        status={
          data.isActive ? (
            <ExpiryBadge state={data.state} />
          ) : (
            <Badge tone="neutral">{data.renewedById ? "Renewed" : "Inactive"}</Badge>
          )
        }
        facts={[
          { label: "Kind", value: LICENCE_KIND_LABELS[data.kind] },
          { label: "Number", value: <span className="font-mono">{data.number}</span> },
          { label: "For", value: licenceScope(data) },
          { label: "Expiry", value: expiryText(data.expiresOn, data.daysToExpiry, formatDate) },
        ]}
        primaryAction={
          manage ? (
            <Button onClick={() => router.push(`/compliance/licences/new?renews=${data.id}`)}>
              <RefreshCw aria-hidden />
              Record the renewal
            </Button>
          ) : undefined
        }
        actions={
          manage
            ? [
                {
                  label: "Retire this licence",
                  icon: XCircle,
                  destructive: true,
                  onSelect: () => setRetiring(true),
                },
              ]
            : []
        }
        tabs={[
          {
            value: "licence",
            label: "Licence",
            content: (
              <div className="flex max-w-2xl flex-col gap-4">
                <dl className="grid gap-x-6 gap-y-3 rounded-lg border bg-card p-4 text-sm sm:grid-cols-2">
                  <Fact label="Issued by">{data.authority ?? "—"}</Fact>
                  <Fact label="Issued on">{data.issuedOn ? formatDate(data.issuedOn) : "—"}</Fact>
                  <Fact label="Renewal task opens">
                    {data.renewalLeadDays} days before it expires
                  </Fact>
                  <Fact label="Renewal task">
                    {data.openTaskId ? (
                      <Link href="/compliance/tasks" className="underline underline-offset-2">
                        Open
                      </Link>
                    ) : (
                      "None open"
                    )}
                  </Fact>
                  {data.renewsLicenceId ? (
                    <Fact label="Renews">
                      <Link
                        href={licenceRoute(data.renewsLicenceId)}
                        className="underline underline-offset-2"
                      >
                        The previous licence
                      </Link>
                    </Fact>
                  ) : null}
                  {data.renewedById ? (
                    <Fact label="Renewed by">
                      <Link
                        href={licenceRoute(data.renewedById)}
                        className="underline underline-offset-2"
                      >
                        The new licence
                      </Link>
                    </Fact>
                  ) : null}
                </dl>
                <FileLinks fileIds={data.fileIds} />
                {data.note ? <p className="text-sm">{data.note}</p> : null}
                <p className="text-sm text-muted-foreground">
                  Recorded {formatDateTime(data.createdAt)}
                </p>
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "licence", entityId: data.id }}
      />
      <ConfirmDialog
        open={retiring}
        onOpenChange={setRetiring}
        title={`Retire ${data.title}?`}
        description="For a licence no longer needed (a site closed, a permit withdrawn). Say why. To record a renewal, use Record the renewal instead."
        confirmLabel="Retire"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            {
              method: "post",
              path: `/compliance/licences/${data.id}/deactivate`,
              body: { reason },
            },
            {
              onSuccess: () => {
                toast.success("Licence retired");
                setRetiring(false);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
    </>
  );
}
