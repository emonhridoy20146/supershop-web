"use client";

import { formatQty, milliQty, type FileDto, type LicenceDto } from "@supershop/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, FilePlus2, FileText, X } from "lucide-react";
import { ImageUploadButton } from "@/components/image-upload";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { EXPIRY_STATE } from "./model";

export const complianceKeys = {
  all: ["compliance"] as const,
  list: (kind: string, query: object) => ["compliance", kind, query] as const,
  one: (kind: string, id: string) => ["compliance", kind, "one", id] as const,
};

/** Every compliance write refreshes the module and the audit trail. */
export function useComplianceMutation<T = unknown>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "patch"; path: string; body: unknown }) =>
      api[input.method]<T>(input.path, input.body),
    onSuccess: () =>
      Promise.all(
        [complianceKeys.all, ["audit"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

export function ExpiryBadge({ state }: { state: LicenceDto["state"] }) {
  const shown = EXPIRY_STATE[state];
  return <Badge tone={shown.tone}>{shown.label}</Badge>;
}

/** Uploaded scans, as links. */
export function FileLinks({ fileIds }: { fileIds: readonly string[] }) {
  if (fileIds.length === 0)
    return <p className="text-sm text-muted-foreground">No scans attached.</p>;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Scans">
      {fileIds.map((fileId, index) => (
        <li key={fileId}>
          <a
            href={`/api/v1/files/${fileId}/content`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-sm underline-offset-2 hover:underline"
          >
            <FileText aria-hidden className="size-4" />
            Scan {index + 1}
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Attach scans (`document_attachment`), up to ten. */
export function ScansField({
  files,
  onChange,
}: {
  files: readonly FileDto[];
  onChange: (files: FileDto[]) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2 md:col-span-2">
      <legend className="mb-1 text-sm font-medium">Scans</legend>
      {files.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label="Scans attached">
          {files.map((file, index) => (
            <li
              key={file.id}
              className="flex items-center gap-1 rounded-md border py-1 pl-2 text-sm"
            >
              <BadgeCheck aria-hidden className="size-4 text-success-strong" />
              {file.originalName ?? `Scan ${index + 1}`}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove ${file.originalName ?? `scan ${index + 1}`}`}
                onClick={() => onChange(files.filter((entry) => entry.id !== file.id))}
              >
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {files.length < 10 ? (
        <div>
          <ImageUploadButton
            purpose="document_attachment"
            onUploaded={(file) => onChange([...files, file])}
          >
            <FilePlus2 aria-hidden />
            Attach a scan
          </ImageUploadButton>
        </div>
      ) : null}
    </fieldset>
  );
}

export const licenceRoute = (id: string) => `/compliance/licences/${id}`;

export function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  );
}

export const scaleRoute = (id: string) => `/compliance/scales/${id}`;
export const capacityText = (milli: number | null) =>
  milli === null ? "—" : `${formatQty(milliQty(milli))} kg`;
