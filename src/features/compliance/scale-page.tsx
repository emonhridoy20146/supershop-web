"use client";

import { businessDateOf, type FileDto, type ScaleDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { Scale, XCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DocumentPage } from "@/components/document-page";
import { Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { expiryText } from "./model";
import {
  capacityText,
  complianceKeys,
  ExpiryBadge,
  FileLinks,
  ScansField,
  useComplianceMutation,
} from "./registers-parts";

/** CMP-03: one scale — its verification history; record a new verification or retire it. */
export function ScalePage({ id }: { id: string }) {
  const { can } = useSession();
  const [dialog, setDialog] = useState<"verify" | "retire" | null>(null);
  const mutation = useComplianceMutation();
  const item = useQuery({
    queryKey: complianceKeys.one("scales", id),
    queryFn: () => api.get<ScaleDto>(`/compliance/scales/${id}`),
  });
  const crumbs = [{ label: "Scales", href: "/compliance/scales" }];
  if (item.isPending || item.isError)
    return (
      <>
        <PageHeader title="Scale" breadcrumbs={crumbs} />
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
        title={<span className="font-mono">{data.serialNo}</span>}
        breadcrumbs={[...crumbs, { label: data.serialNo }]}
        status={
          data.isActive ? <ExpiryBadge state={data.state} /> : <Badge tone="neutral">Retired</Badge>
        }
        facts={[
          { label: "Site", value: `${data.branch.code} · ${data.branch.name}` },
          { label: "Where", value: data.location ?? "—" },
          {
            label: "Make and model",
            value: [data.make, data.model].filter(Boolean).join(" ") || "—",
          },
          { label: "Weighs up to", value: capacityText(data.capacityMilli) },
          {
            label: "Verification",
            value: expiryText(data.expiresOn, data.daysToExpiry, formatDate),
          },
        ]}
        primaryAction={
          manage ? (
            <Button onClick={() => setDialog("verify")}>
              <Scale aria-hidden />
              Record a verification
            </Button>
          ) : undefined
        }
        actions={
          manage
            ? [
                {
                  label: "Retire this scale",
                  icon: XCircle,
                  destructive: true,
                  onSelect: () => setDialog("retire"),
                },
              ]
            : []
        }
        tabs={[
          {
            value: "verifications",
            label: "Verifications",
            content: (
              <ol className="flex max-w-2xl flex-col gap-2" aria-label="Verifications">
                {data.verifications.map((entry) => (
                  <li
                    key={`${entry.verificationNo}-${entry.recordedAt}`}
                    className="flex flex-col gap-1 rounded-lg border bg-card p-3 text-sm"
                  >
                    <span className="font-medium">Certificate {entry.verificationNo}</span>
                    <span className="text-muted-foreground">
                      Verified {formatDate(entry.verifiedOn)} · lapses {formatDate(entry.expiresOn)}
                    </span>
                    <FileLinks fileIds={entry.fileIds} />
                  </li>
                ))}
              </ol>
            ),
          },
        ]}
        timeline={{ entityType: "scale", entityId: data.id }}
      />
      <Dialog
        open={dialog === "verify"}
        onOpenChange={(open) => (open ? undefined : setDialog(null))}
      >
        <DialogContent>
          {dialog === "verify" ? <VerifyForm scale={data} onDone={() => setDialog(null)} /> : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={dialog === "retire"}
        onOpenChange={(open) => (open ? undefined : setDialog(null))}
        title={`Retire scale ${data.serialNo}?`}
        description="When it is taken out of use or replaced. Say why."
        confirmLabel="Retire"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            { method: "post", path: `/compliance/scales/${data.id}/deactivate`, body: { reason } },
            {
              onSuccess: () => {
                toast.success("Scale retired");
                setDialog(null);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
    </>
  );
}

function VerifyForm({ scale, onDone }: { scale: ScaleDto; onDone: () => void }) {
  const mutation = useComplianceMutation<ScaleDto>();
  const [verificationNo, setVerificationNo] = useState("");
  const [verifiedOn, setVerifiedOn] = useState(businessDateOf(new Date()));
  const [expiresOn, setExpiresOn] = useState("");
  const [files, setFiles] = useState<FileDto[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!verificationNo.trim()) return setProblem("Enter the certificate number");
        if (!expiresOn || expiresOn <= verifiedOn)
          return setProblem("Enter when it lapses, after the verification day");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: `/compliance/scales/${scale.id}/verify`,
            body: {
              verificationNo: verificationNo.trim(),
              verifiedOn,
              expiresOn,
              fileIds: files.map((file) => file.id),
            },
          },
          {
            onSuccess: () => {
              toast.success("Verification recorded");
              onDone();
            },
            onError: (failure) => setProblem(errorMessage(failure)),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Record a verification</DialogTitle>
        <DialogDescription>
          The new BSTI certificate for scale {scale.serialNo}. Its renewal task closes.
        </DialogDescription>
      </DialogHeader>
      <Field id="verify-no" label="Certificate number" required>
        <Input
          id="verify-no"
          value={verificationNo}
          maxLength={60}
          onChange={(event) => setVerificationNo(event.target.value)}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="verify-on" label="Verified on" required>
          <Input
            id="verify-on"
            type="date"
            value={verifiedOn}
            onChange={(event) => setVerifiedOn(event.target.value)}
          />
        </Field>
        <Field id="verify-expires" label="Lapses on" required>
          <Input
            id="verify-expires"
            type="date"
            value={expiresOn}
            min={verifiedOn}
            onChange={(event) => setExpiresOn(event.target.value)}
          />
        </Field>
      </div>
      <ScansField files={files} onChange={setFiles} />
      {problem ? <FormError message={problem} /> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          Record
        </Button>
      </DialogFooter>
    </form>
  );
}
